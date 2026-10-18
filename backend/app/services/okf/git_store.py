import os
from pathlib import Path
import git
from app.core.config import settings
from app.core.logging import logger
from app.schemas.okf import OKFBundleExtractionResult
from app.services.okf.extractor import generate_concept_markdown

def save_and_commit_okf_bundle(
    bundle_id: str,
    bundle_result: OKFBundleExtractionResult,
) -> str:
    """Writes OKF concepts as Markdown files with YAML frontmatter and commits to a local Git repository."""
    base_dir = Path(getattr(settings, "okf_bundles_dir", "./okf_bundles")).resolve()
    base_dir.mkdir(parents=True, exist_ok=True)

    # Initialize or open git repo
    try:
        repo = git.Repo(base_dir)
    except (git.InvalidGitRepositoryError, git.NoSuchPathError):
        repo = git.Repo.init(base_dir)
        with repo.config_writer() as cw:
            cw.set_value("user", "name", getattr(settings, "okf_git_author_name", "KnowledgeBench Engine"))
            cw.set_value("user", "email", getattr(settings, "okf_git_author_email", "engine@knowledgebench.local"))

    # Bundle folder: ./okf_bundles/<bundle_id>/
    bundle_folder = base_dir / bundle_id
    bundle_folder.mkdir(parents=True, exist_ok=True)

    # Write README.md / index for the bundle
    index_path = bundle_folder / "README.md"
    index_content = (
        f"# {bundle_result.bundle_name}\n\n"
        f"**Summary:** {bundle_result.summary}\n\n"
        f"**Extracted at:** {bundle_result.extracted_at.isoformat()}\n\n"
        f"## Concepts ({len(bundle_result.concepts)})\n\n"
    )
    for c in bundle_result.concepts:
        index_content += f"- [{c.title}](./{c.identifier}.md) — *{c.concept_type}* (Confidence: {c.confidence_score * 100:.0f}%)\n"

    index_path.write_text(index_content, encoding="utf-8")

    # Write each concept file
    for c in bundle_result.concepts:
        concept_md = generate_concept_markdown(c)
        file_path = bundle_folder / f"{c.identifier}.md"
        file_path.write_text(concept_md, encoding="utf-8")

    # Git add and commit
    try:
        repo.git.add(A=True)
        commit_msg = f"feat(okf): snapshot bundle {bundle_id} - '{bundle_result.bundle_name[:50]}' ({len(bundle_result.concepts)} concepts)"
        commit = repo.index.commit(commit_msg)
        commit_sha = commit.hexsha
        logger.info(f"okf_git_bundle_committed bundle_id={bundle_id} commit_sha={commit_sha[:8]}")
        return commit_sha
    except Exception as e:
        logger.warning(f"okf_git_commit_failed: {e}")
        # Return fallback pseudo SHA if git commit had no changes or error
        return "git-local-snapshot"
