# KnowledgeBench — Frontend Redesign & Implementation Plan

> **Design Tokens:** Deep Navy `#080c14` background | `#0d1527` card surface | `#1e293b` borders  
> **Accent Colors:** Primary Cyan `#38bdf8` | Verified Emerald `#10b981` | Knowledge Violet `#a855f7`  
> **Framework:** React 18/19 + TypeScript + Vite + Tailwind CSS + Framer Motion  
> **State Management:** Zustand + React Query  

---

## 1. Primary Navigation Structure

The application simplifies from 7 cluttered routes to exactly **4 focused primary screens**:

```
1. 🔍 Research               (/)
2. 📚 My Library            (/library)
3. 🕸 Knowledge Explorer    (/explorer)
4. 📜 Research History       (/history)

⚙️ Settings                 (/settings or bottom sidebar trigger)
```

---

## 2. Screen 1: Research (Primary Product Experience)

### 2.1 Purpose
The central workspace where users conduct multi-source, evidence-grounded research. It prioritizes the conversation thread, instant question submission, verified citations, and transparent knowledge provenance.

### 2.2 Layout & Components
- **Top Scope Bar:**
  - Active collection dropdown pill (`All Library Documents`, or specific Collection like `Quantum Computing`).
  - Web discovery toggle ("Enable arXiv & Web Discovery if library lacks evidence").
- **Conversation Thread (`ResearchWorkspace.tsx`):**
  - **Empty State:** Clean welcoming hero: KnowledgeBench logo with gentle glow, sample prompts with one-click injection, library document count pill.
  - **User Message Card:** Compact bubble on right, with query text and timestamp.
  - **Assistant Answer Card (`AnswerContainer.tsx`):**
    - Executive Summary paragraph.
    - `## Key Findings` with structured bullet points and inline citation badges `[1]`, `[2]`.
    - `## Limitations & Boundary Conditions` highlighting missing evidence or contradictions.
    - Action bar: `Copy Answer`, `Export Markdown`, `Inspect Evidence`.
- **Question Composer (`QuestionComposer.tsx`):**
  - Sticky bottom multiline textarea with auto-resizing.
  - Keyboard shortcuts: `Enter` to submit, `Shift + Enter` for new line.
  - Focus state: Smooth border transition to `#38bdf8` with soft ambient glow.
  - Active state: Submit button with arrow icon, loading spinner when streaming.
- **Right Contextual Drawer (`ResearchSidePanel.tsx`):**
  - Collapsible side panel (380px desktop, full overlay on mobile).
  - **Tab 1: Sources:** Cards for every cited passage. Shows paper title, authors, year, similarity score, and verbatim excerpt.
  - **Tab 2: Knowledge:** Concept nodes activated by the query, relation types (`depends_on`, `contradicts`), and link to Knowledge Explorer.
  - **Tab 3: Retrieval Details:** Technical diagnostics (chunks retrieved, RRF score, FastEmbed latency, Groq token count).

### 2.3 Interactions & Animations
- Staggered answer reveal (duration 300ms, fade and 10px upward slide).
- Citation badges `[1]`, `[2]` pulse gently on hover; clicking one automatically opens the Sources drawer and scrolls to the exact cited passage.
- Smooth exit and entry for multi-turn messages without jarring page jumps.

---

## 3. Screen 2: My Library (Knowledge Base Management)

### 3.1 Purpose
Empowers users to build, organize, and monitor their persistent research knowledge base.

### 3.2 Internal Tabs
```
[ 📄 Documents (14) ]    [ 🌐 Discover Papers ]    [ 📁 Collections (3) ]
```

#### Tab A: Documents (`LibraryDocumentsTab.tsx`)
- Drag-and-drop file upload zone supporting `.pdf`, `.docx`, `.txt`.
- Multi-file batch upload progress tracker.
- Document list table:
  - Columns: Title & Authors, Year, Collection Tags, Chunk Count, Status Badge, Actions.
  - Status Badges:
    - `Uploaded` (gray)
    - `Extracting Text` (blue spinner)
    - `Chunking & Indexing` (violet spinner)
    - `Extracting Knowledge` (cyan spinner)
    - `Ready` (emerald checkmark)
    - `Error` (rose alert with retry button)
  - Actions: Open document preview, view chunks, reprocess, delete.

#### Tab B: Discover Papers (`DiscoverPapersTab.tsx`)
- Search bar integrating real-time arXiv API.
- Filter by Category (cs.AI, cs.CL, physics, math, quant-ph).
- Result cards:
  - Paper title, primary authors, published date, abstract excerpt, arXiv ID.
  - Direct "Import to Library" button.
  - When clicked, fetches paper metadata & abstract into the user's selected collection, triggers background chunking, embedding, and OKF concept extraction.

#### Tab C: Collections (`CollectionsTab.tsx`)
- Grid of user research collections (e.g. `LLM Architectures`, `State Space Models`, `Neuro-Symbolic AI`).
- Create Collection Modal: Name, description, icon/color tag.
- Cards show: Document count, total chunks, creation date, "Open in Research" quick action.

---

## 4. Screen 3: Knowledge Explorer (OKF Semantic Intelligence)

### 4.1 Purpose
Interactive exploration of Open Knowledge Format concepts, typed relationships, and Git-versioned knowledge bundles.

### 4.2 Internal Views
```
[ 🕸 Knowledge Graph ]    [ 🏷 Concepts Catalog ]    [ 📄 OKF Knowledge Files ]
```

#### View 1: Knowledge Graph (`GraphCanvasView.tsx`)
- Interactive SVG network visualizer.
- Nodes colored by Concept Type:
  - `Architecture` (Cyan `#38bdf8`)
  - `Theory` (Blue `#60a5fa`)
  - `Mechanism` (Emerald `#10b981`)
  - `Limitation` (Rose `#f43f5e`)
- Directed edges with relationship badges (`depends_on`, `relates_to`, `contradicts`, `subconcept_of`).
- Canvas controls: Zoom in/out, pan, reset zoom, search node by title, filter by concept type.
- Node click opens details side-card: definition, key facts, supporting papers, and provenance text.

#### View 2: Concepts Catalog (`ConceptsListView.tsx`)
- Searchable, filterable list of all extracted concepts across the user's documents.
- Shows concept name, type badge, confidence score (0-100%), linked document count, and degree of connections.

#### View 3: Knowledge Files (`OKFFilesView.tsx`)
- File explorer showing generated `./okf_bundles/<bundle_id>/` Git directory.
- Split screen: File list on left, syntax-highlighted Markdown + YAML frontmatter preview on right.
- Displays Git commit SHA snapshot and validation badge (`OKF Spec Compliant`).

---

## 5. Screen 4: Research History

### 5.1 Purpose
Review previous research sessions, re-open past conversations, and export synthesis reports.

### 5.2 Layout & Components
- Search bar filtering previous queries by keyword and collection.
- Timeline of research sessions:
  - Session title (derived from original research question).
  - Date and time relative stamp ("2 hours ago", "Yesterday").
  - Collection badge.
  - Answer preview (first 140 characters).
  - Citations count and document sources count.
- Actions:
  - `Reopen Session`: Restores the full multi-turn conversation into the Research workspace.
  - `Export`: Downloads session as clean Markdown or JSON.
  - `Delete`: Removes session.

---

## 6. Header Background Activity Indicator

Located in the top header (`TopHeader.tsx`):
- Compact animated pill:
  - **Idle State:** Emerald dot with text `Library Indexed (14 papers)`.
  - **Processing State:** Animated cyan spinner with text `Processing: "Attention Is All You Need.pdf" (Stage 3/5: Chunking)`.
  - Clicking pill opens a lightweight dropdown showing active background jobs, completed jobs, and retry options for failed uploads.

---

## 7. Responsive Breakpoint Plan

| Breakpoint | Sidebar Behavior | Main Content Layout | Right Context Drawer |
| :--- | :--- | :--- | :--- |
| **Desktop (≥1280px)** | Expanded (240px) | Max-width 1200px centered | Fixed 380px right panel |
| **Tablet (768px - 1279px)**| Collapsed to icons (64px) | Full remaining width | Toggleable slide-over drawer |
| **Mobile (<768px)** | Bottom navigation or drawer | Full width stacked | Full-screen modal overlay |

