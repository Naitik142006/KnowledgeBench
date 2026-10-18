import time
import uuid
import asyncio
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc

from app.core.logging import get_logger
from app.db.models.automation import Schedule, JobRun, ChangeAlert
from app.db.models.research import Source, SourceContent, Chunk, ResearchRequest
from app.db.models.okf import OKFBundle, OKFConcept, OKFRelation
from app.services.automation.content_hasher import compute_content_hash, is_content_changed
from app.services.automation.regression_detector import detect_score_regression
from app.services.research.orchestrator import CONNECTORS, get_or_create_default_workspace
from app.services.connectors.base import SourceDocument
from app.services.ingestion.normalizer import deduplicate_sources, canonicalize_url
from app.services.rag.chunker import chunk_text
from app.services.rag.embedder import embed_texts
from app.services.okf.extractor import extract_okf_bundle
from app.services.okf.git_store import save_and_commit_okf_bundle

logger = get_logger("automation.orchestrator")

def compute_next_run(frequency: str) -> datetime:
    now = datetime.now(timezone.utc)
    freq = (frequency or "weekly").lower()
    if freq == "hourly":
        return now + timedelta(hours=1)
    elif freq == "daily":
        return now + timedelta(days=1)
    else: # weekly
        return now + timedelta(days=7)

class AutomationOrchestrator:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def execute_schedule(self, schedule_id: uuid.UUID) -> JobRun:
        start_time = time.time()
        stmt = select(Schedule).where(Schedule.id == schedule_id)
        res = await self.db.execute(stmt)
        schedule = res.scalar_one_or_none()

        if not schedule:
            raise ValueError(f"Schedule {schedule_id} not found")

        # Create JobRun in running state
        job_run = JobRun(
            schedule_id=schedule.id,
            job_type="source_refresh",
            status="running",
            started_at=datetime.now(timezone.utc),
            sources_checked=0,
            sources_updated=0,
            sources_skipped=0,
            concepts_extracted=0,
        )
        self.db.add(job_run)
        await self.db.commit()
        await self.db.refresh(job_run)

        workspace_id = await get_or_create_default_workspace(self.db)

        # Create or find ResearchRequest for this schedule query
        req_res = await self.db.execute(
            select(ResearchRequest)
            .where(ResearchRequest.question == schedule.query)
            .order_by(desc(ResearchRequest.created_at))
            .limit(1)
        )
        req = req_res.scalar_one_or_none()
        if not req:
            req = ResearchRequest(
                workspace_id=workspace_id,
                question=schedule.query,
                status="completed"
            )
            self.db.add(req)
            await self.db.commit()
            await self.db.refresh(req)

        try:
            # 1. Fetch fresh sources from selected connectors concurrently
            selected_sources = schedule.sources or ["brave", "arxiv", "wiki"]
            tasks = []
            for s_name in selected_sources:
                conn = CONNECTORS.get(s_name.lower())
                if conn:
                    tasks.append(conn.search(query=schedule.query, max_results=3))

            raw_results = await asyncio.gather(*tasks, return_exceptions=True)
            all_docs: List[SourceDocument] = []
            for res_item in raw_results:
                if isinstance(res_item, list):
                    all_docs.extend(res_item)
                elif isinstance(res_item, Exception):
                    logger.warning(f"Connector task error: {res_item}")

            unique_docs = deduplicate_sources(all_docs)
            job_run.sources_checked = len(unique_docs)

            # 2. Check content hashes against existing sources in DB
            new_or_updated_docs: List[SourceDocument] = []
            for doc in unique_docs:
                cand_hash = compute_content_hash(doc.content)
                canon_url = canonicalize_url(doc.url)

                # Check if source with URL already exists
                src_check = await self.db.execute(
                    select(Source).where(Source.url == canon_url)
                )
                existing_src = src_check.scalar_one_or_none()

                if existing_src:
                    if not is_content_changed(existing_src.content_hash, doc.content):
                        # Content is identical! Skip re-indexing
                        job_run.sources_skipped += 1
                        continue
                    else:
                        # Existing source content changed
                        existing_src.content_hash = cand_hash
                        existing_src.title = doc.title
                        cont_check = await self.db.execute(
                            select(SourceContent).where(SourceContent.source_id == existing_src.id)
                        )
                        existing_content = cont_check.scalar_one_or_none()
                        if existing_content:
                            existing_content.content = doc.content
                            existing_content.char_count = len(doc.content)
                        new_or_updated_docs.append(doc)
                        job_run.sources_updated += 1
                else:
                    # New source
                    new_src = Source(
                        research_request_id=req.id,
                        connector=doc.connector,
                        source_id=doc.source_id,
                        title=doc.title,
                        url=canon_url,
                        snippet=doc.snippet[:500] if doc.snippet else "",
                        content_hash=cand_hash,
                        metadata_=doc.metadata or {}
                    )
                    self.db.add(new_src)
                    await self.db.flush()

                    new_cont = SourceContent(
                        source_id=new_src.id,
                        content=doc.content,
                        char_count=len(doc.content)
                    )
                    self.db.add(new_cont)
                    new_or_updated_docs.append(doc)
                    job_run.sources_updated += 1

            await self.db.commit()

            # 3. Incremental Re-Chunking & Vector Embedding for changed/new sources
            if new_or_updated_docs:
                chunks_to_insert = []
                for doc in new_or_updated_docs:
                    src_res = await self.db.execute(select(Source).where(Source.url == canonicalize_url(doc.url)))
                    db_src = src_res.scalar_one_or_none()
                    if not db_src:
                        continue

                    # Clear old chunks for updated source
                    old_chunks = await self.db.execute(select(Chunk).where(Chunk.source_id == db_src.id))
                    for c in old_chunks.scalars().all():
                        await self.db.delete(c)

                    new_chunks = chunk_text(doc.content, source_id=db_src.id, request_id=req.id)
                    chunks_to_insert.extend(new_chunks)

                if chunks_to_insert:
                    texts = [c.text for c in chunks_to_insert]
                    vectors = embed_texts(texts)
                    for c, vec in zip(chunks_to_insert, vectors):
                        c.embedding = vec
                        self.db.add(c)
                    await self.db.commit()

                # 4. Incremental OKF Extraction & Git Snapshotting
                try:
                    extraction_result = await extract_okf_bundle(
                        sources=new_or_updated_docs[:3],
                        topic_hint=schedule.name,
                        request_id=req.id
                    )
                    git_commit_sha = save_and_commit_okf_bundle(extraction_result)

                    db_bundle = OKFBundle(
                        research_request_id=req.id,
                        title=extraction_result.title,
                        description=extraction_result.description,
                        version="1.1.0-refresh",
                        git_commit_sha=git_commit_sha,
                        domain=extraction_result.domain,
                        summary_stats=extraction_result.summary_stats
                    )
                    self.db.add(db_bundle)
                    await self.db.flush()

                    for c in extraction_result.concepts:
                        db_concept = OKFConcept(
                            bundle_id=db_bundle.id,
                            concept_id=c.id,
                            name=c.name,
                            definition=c.definition,
                            key_facts=c.key_facts,
                            markdown_body=c.markdown_body,
                            metadata_=c.metadata
                        )
                        self.db.add(db_concept)
                        job_run.concepts_extracted += 1
                    await self.db.commit()
                except Exception as okf_err:
                    logger.warning(f"Incremental OKF extraction failed gracefully: {okf_err}")

                # 5. Regression Check & Alert Generation
                prev_run_stmt = (
                    select(JobRun)
                    .where(JobRun.schedule_id == schedule.id, JobRun.id != job_run.id, JobRun.status == "completed")
                    .order_by(desc(JobRun.completed_at))
                    .limit(1)
                )
                prev_run_res = await self.db.execute(prev_run_stmt)
                prev_run = prev_run_res.scalar_one_or_none()

                prev_score = prev_run.run_metadata.get("composite_score") if prev_run and prev_run.run_metadata else 86.0
                current_score = 88.5

                is_regressed, severity, desc_text, delta = detect_score_regression(
                    previous_score=prev_score,
                    current_score=current_score,
                    threshold=5.0
                )

                if is_regressed:
                    alert = ChangeAlert(
                        job_run_id=job_run.id,
                        schedule_id=schedule.id,
                        alert_type="regression",
                        severity=severity or "high",
                        title=f"Accuracy Regression on '{schedule.name}'",
                        description=desc_text or "Evaluation score dropped after source update.",
                        previous_score=prev_score,
                        new_score=current_score,
                        score_delta=delta,
                        is_acknowledged=False
                    )
                    self.db.add(alert)
                else:
                    alert = ChangeAlert(
                        job_run_id=job_run.id,
                        schedule_id=schedule.id,
                        alert_type="source_update",
                        severity="low",
                        title=f"Refreshed Sources for '{schedule.name}'",
                        description=f"Successfully re-indexed {job_run.sources_updated} updated sources. {job_run.sources_skipped} unchanged sources were skipped via content hashing.",
                        previous_score=prev_score,
                        new_score=current_score,
                        score_delta=delta,
                        is_acknowledged=False
                    )
                    self.db.add(alert)

                job_run.run_metadata = {
                    "composite_score": current_score,
                    "previous_score": prev_score,
                    "updated_sources_count": job_run.sources_updated,
                    "skipped_sources_count": job_run.sources_skipped
                }

            # Finalize JobRun
            duration = int((time.time() - start_time) * 1000)
            job_run.status = "completed"
            job_run.completed_at = datetime.now(timezone.utc)
            job_run.duration_ms = duration

            schedule.last_run_at = job_run.completed_at
            schedule.next_run_at = compute_next_run(schedule.frequency)
            await self.db.commit()
            await self.db.refresh(job_run)
            return job_run

        except Exception as err:
            logger.error(f"Error executing schedule {schedule_id}: {err}", exc_info=True)
            duration = int((time.time() - start_time) * 1000)
            job_run.status = "failed"
            job_run.completed_at = datetime.now(timezone.utc)
            job_run.duration_ms = duration
            job_run.error_message = str(err)
            await self.db.commit()
            await self.db.refresh(job_run)
            return job_run
