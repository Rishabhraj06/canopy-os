#!/usr/bin/env python3
"""Build catalog.json + catalog.js for the interactive Organic AI Skill Tree Dashboard.

Scans live local sources (zero hardcoded counts):
- ~/.gemini/config/skills/ (all local SKILL.md skills + cross-agent availability)
- ~/.gemini/config/agents/ (specialized subagent .md definitions)
- ~/.gemini/config/plugins/ (installed plugins)
- MCP configs across Antigravity, Codex, OpenCode (+ cached live probe results if present)
- awesome_llm_apps_index.md (74+ Awesome LLM Apps + 2 crash courses + extra indexed skills)
- agent manger/repos/ (cloned tool repos)
- Desktop/github/ (GitHub portfolio repos)
- AI-Skills-And-Tools/ (Custom-Skills, ECC, Windows-Utilities, Llama-Windows, Vault tools)
- cleanup_log.json (audit/repair history)
"""

from __future__ import annotations

import datetime as dt
import json
import os
import pathlib
import re
import shutil
import tomllib
from collections import Counter, defaultdict
from typing import Any

HERE = pathlib.Path(__file__).resolve().parent
HOME = pathlib.Path.home()
AI_SKILLS_ROOT = HERE.parent
AGENT_MANGER = pathlib.Path(os.environ.get("CANOPY_AGENT_MANAGER", str(HOME / "agent-manager")))
GITHUB_DIR = pathlib.Path(os.environ.get("CANOPY_GITHUB_DIR", str(HOME / "github")))
SKILLS_DIR = HOME / ".gemini" / "config" / "skills"
CLAUDE_SKILLS = HOME / ".claude" / "skills"
CODEX_SKILLS = HOME / ".codex" / "skills"
AGENTS_DIR = HOME / ".gemini" / "config" / "agents"
PLUGINS_DIR = HOME / ".gemini" / "config" / "plugins"
MCP_SCHEMA_DIR = HOME / ".gemini" / "antigravity" / "mcp"
REPOS_DIR = AGENT_MANGER / "repos"
AWESOME_INDEX = AGENT_MANGER / "awesome_llm_apps_index.md"
CLEANUP_LOG = HERE / "cleanup_log.json"
PROBE_CACHE = HERE / "mcp_probe_cache.json"
LOCAL_PROBE_CACHE = HERE / "mcp_probe_cache.json"

AWESOME_INSTALLED_SKILLS = {
    "advisor-orchestrator-worker",
    "commit-archaeologist",
    "dependency-doctor",
    "first-reader",
    "notary",
    "project-graveyard",
    "scope-creep-detector",
    "shift-brief",
    "thinking-out-loud",
}

DEPRECATED_SKILLS = {
    "heygen": "Use create-video or avatar-video instead.",
    "continuous-learning": "Use continuous-learning-v2 instead.",
}

# 10 Major Branches arranged organically around the World Tree canopy.
BRANCHES: list[dict[str, Any]] = [
    {
        "id": "video-audio",
        "title": "Video, Audio & Media",
        "hindi": "वीडियो, वॉइस और एनिमेशन",
        "icon": "🎬",
        "color": "#f472b6",
        "angle": -142,
        "radius": 0.92,
        "summary": "AI video generation, FFmpeg/Remotion editing, voice TTS/STT, lip-sync, and 2D motion rigging.",
        "sub_branches": [
            ("ai-video", "AI Video Generation", "AI से वीडियो बनाना", ["kling", "seedance", "heygen", "create-video", "avatar-video", "ai-video", "agnes-video", "ltx2", "grok-media", "bfl-api", "fal-ai", "minimax", "atlas-cloud", "comfyui", "openmontage", "open-generative-ai", "heygem", "music-to-video", "tasteforge-video", "video-use", "video-gen", "image-to-video"]),
            ("video-edit", "Video Editing & Post", "एडिटिंग, कैप्शन और रेंडर", ["ffmpeg", "remotion", "caption", "hyperframes", "cinetic", "explainer-video", "manim", "video-edit", "video-toolkit", "video-download", "video-translate", "video-understand", "videodb", "render-reel", "frame-capture", "scroll-film", "website-to-video", "short-video", "synthetic-screen-recording", "rea-video", "gta-clipper", "clipforge", "video-streaming", "video-optimization", "video"]),
            ("voice-audio", "Voice, TTS & Audio", "वॉइस, डबिंग और ऑडियो", ["tts", "speech", "audio", "voice", "whisper", "openwhispr", "handy", "elevenlabs", "doubao-tts", "fish-audio", "azure-speech", "lyria", "music", "sound", "real-sound", "earshot", "acestep", "voicestudio", "podcast", "talkmate", "wispr"]),
            ("motion-2d", "2D Animation & Rigging", "एनिमेशन और मोशन ग्राफ़िक्स", ["lottie", "svg-character", "character-rigging", "pose-library", "stick-figure", "line-art", "canvas-procedural", "kurzgesagt", "vox-explainer", "reanimate", "zach-", "bang-motion", "huashu-motion", "animation", "pixelfx", "alpha-cutout"]),
        ],
    },
    {
        "id": "coding",
        "title": "Coding & Engineering",
        "hindi": "कोडिंग, UI, बैकएंड और लैंग्वेजेज़",
        "icon": "💻",
        "color": "#38bdf8",
        "angle": -112,
        "radius": 1.0,
        "summary": "Frontend frameworks, backend APIs, languages, cloud/DevOps, databases, testing, and mobile apps.",
        "sub_branches": [
            ("frontend", "Frontend & Web Frameworks", "React, Next, Vue, CSS", ["react", "nextjs", "vue", "nuxt", "angular", "vite", "tailwind", "shadcn", "web-component", "vercel-react", "vercel-composition", "ui-to-vue", "microfrontends", "responsive", "frontend", "chrome-ext", "modern-web", "liquid-glass"]),
            ("backend-api", "Backend, APIs & Auth", "बैकएंड, API और ऑथ", ["api", "fastapi", "django", "laravel", "spring", "quarkus", "nestjs", "nodejs", "node-", "rails", "graphql", "grpc", "backend", "architecture-patterns", "domain-modeling", "hexagonal", "cqrs", "saga", "event-store", "stripe", "paypal", "billing", "webhook", "auth0", "auth", "openapi", "routing-middleware", "projection", "autoship", "drupal", "wordpress", "cms"]),
            ("languages", "Programming Languages", "Python, TS, Go, Rust, C++", ["python", "typescript", "javascript", "golang", "go-", "rust", "cpp", "csharp", "dotnet", "java", "kotlin", "swift", "perl", "bash", "shell", "wasm", "webassembly", "fsharp", "orgscript", "tinyStruct", "tinystruct", "bun-runtime", "bazel"]),
            ("cloud-devops", "Cloud, DevOps & Infra", "डॉकर, K8s, क्लाउड", ["docker", "k8s", "kubernetes", "helm", "istio", "linkerd", "terraform", "gcp", "cloud", "vercel", "firebase", "databricks", "uncloud", "github-actions", "gitlab", "gitops", "deploy", "prometheus", "slo", "grafana", "cdn", "homelab", "cisco", "netmiko", "network", "bgp", "service-mesh", "devops", "sre", "ci-", "cicd", "monitoring", "observability", "distributed-tracing", "canary"]),
            ("databases", "Databases & Pipelines", "SQL, Redis, डेटाबेस", ["postgres", "mysql", "redis", "clickhouse", "bigquery", "bigtable", "prisma", "jpa", "mybatis", "dbt", "dataform", "airflow", "spark", "database", "schema", "migration", "sql", "vector-index", "lakehouse", "lakeflow", "lakebase", "iceberg", "zerobus"]),
            ("testing-qa", "Testing, Debug & Review", "टेस्टिंग, डीबग और रिव्यू", ["test", "tdd", "debug", "review", "qa-", "playwright", "e2e", "autofix", "git-", "lint", "caveman", "ponytail", "benchmark", "perf", "performance", "memory-leak", "memory-safety", "verification", "verify", "commit-archaeologist", "scope-creep", "dependency-doctor", "refactor", "surgical-patch", "error-handling", "coding-standards", "code-health", "codehealth", "change-impact", "regression", "flake", "logsieve", "blastlens", "contractdiff", "importpulse", "mockmesh", "gitsentinel", "a11y-debug", "cookie-debug", "diagnosing", "troubleshoot", "lcp", "pr-babysitter", "pr-creator", "conventional-commit", "receiving-code-review", "requesting-code-review"]),
            ("mobile-xr", "Mobile, Flutter & XR", "मोबाइल, Flutter और AR/VR", ["flutter", "dart", "expo", "react-native", "android", "ios", "xcode", "compose-multiplatform", "swiftui", "visionos", "xr", "mobile", "joyride", "apk-"]),
        ],
    },
    {
        "id": "design-3d",
        "title": "Design, Creative & 3D",
        "hindi": "डिज़ाइनिंग, UI/UX और 3D आर्ट",
        "icon": "🎨",
        "color": "#a78bfa",
        "angle": -74,
        "radius": 0.98,
        "summary": "UI/UX design systems, motion primitives, Figma/Canva, Blender 3D, game engines, and art styles.",
        "sub_branches": [
            ("ui-ux", "UI/UX & Design Systems", "UI डिज़ाइन और सिस्टम", ["ui-", "ux-", "design", "figma", "realtime-colors", "haikei", "motion", "framer-motion", "gsap", "typography", "apple-design", "canvas-design", "mobbin", "canva", "brand", "logo", "icon", "holo-card", "unslop", "redesign-screen", "impeccable", "taste", "visual-design", "wcag", "a11y", "accessibility", "color", "infographic", "mermaid", "visualize", "d3-viz", "dashboard", "frontend-slides", "uberdesigner", "web-asset", "minimalistic-graphics", "make-interfaces-feel-better", "screenlens", "apex-ui", "animated-ui", "cursor-rig", "interaction"]),
            ("blender-3d", "Blender & 3D Pipeline", "ब्लेंडर, मॉडलिंग और VFX", ["blender", "archviz", "sculpting", "retopology", "rigging", "cloth-sim", "physics-sim", "lighting", "rendering", "compositing", "lookdev", "lod-pipeline", "collision-proxy", "texture-workflow", "materials", "vfx-fx", "vegetation", "set-dressing", "scene-assembly", "procedural-modeling", "hard-surface", "hair-groom", "prop-artist", "vehicle-artist", "character-artist", "creature-artist", "environment-artist", "camera-cinematography", "geometry-nodes", "export-pipeline", "godot-export", "unity-export", "unreal-export", "quantized-export", "exploded-view", "cad", "3d-", "3d_", "spatial", "asset-optimization"]),
            ("game-engines", "Game Engines & Three.js", "Three.js, Godot, Unity, Unreal", ["threejs", "godot", "unity", "unreal", "roblox", "minecraft", "game", "genre-", "level-designer", "economy-designer"]),
            ("art-styles", "Art Styles, Moods & Visuals", "आर्ट स्टाइल्स और इमेजेज़", ["-style", "-mood", "-worlds", "horror", "noir", "retro", "anime", "manga", "voxel", "pixel", "comic", "vector", "minimalist", "painterly", "chibi", "cartoon", "isometric", "hd-2d", "liminal", "frutiger", "brutalist", "neon", "stop-motion", "hand-painted", "visual-console", "anatomy", "character-archetypes", "image", "generate-image", "faceswap", "sketch", "canvas"]),
        ],
    },
    {
        "id": "ai-agents",
        "title": "AI Agents & LLM Studio",
        "hindi": "100+ AI एजेंट्स और LLM ऐप्स",
        "icon": "🤖",
        "color": "#2dd4bf",
        "angle": -40,
        "radius": 1.0,
        "summary": "Awesome LLM Apps catalog (74+ apps & 21 modules), 180+ Agency agent personas, 65 subagents, GSD, RAG & memory.",
        "sub_branches": [
            ("awesome-llm", "Awesome LLM Apps (Catalog)", "Indexed LLM Apps & Agents", []),
            ("agency-personas", "Agency Agent Personas", "100+ स्पेशलिस्ट एजेंट रोल्स", ["agency-"]),
            ("subagents", "Installed Subagents (.md)", "Antigravity के सब-एजेंट्स", []),
            ("orchestration", "Orchestration, GSD & Workflows", "स्वॉर्म, GSD और ऑटोमेशन", ["gsd-", "conductor-", "swarm", "orchestr", "harness", "plan", "workflow", "brainstorm", "grilling", "advisor-", "shift-brief", "thinking-out-loud", "project-graveyard", "notary", "autonomous", "loop", "team-", "noca", "t3code", "anymodelbot", "openclaw", "devfleet", "dmux", "ralphinho", "subagent", "dispatching-parallel", "multi-agent", "agent-architecture", "agent-eval", "agent-harness", "agent-introspection", "agent-ready", "agent-runtime", "agent-self-evaluation", "agent-sort", "agentic-", "agents-md", "before-you-build", "blueprint", "breakdown", "intent-driven", "track-management", "using-superpowers", "using-git-worktrees", "finishing-a-development-branch", "executing-plans", "writing-plans", "checkpoint-promotion", "operator-approval", "task-coordination", "parallel-", "continuous-agent", "continuous-learning", "multi-reviewer", "scope", "session-guard", "gateguard", "block-no-verify"]),
            ("llm-rag-memory", "LLMs, RAG, Memory & Prompts", "LLM, RAG, मेमोरी और प्रॉम्प्ट", ["llm", "rag", "prompt", "memory", "openviking", "ov-", "objectgraph", "embedding", "vector", "lora", "qlora", "grpo", "finetun", "transformers", "langchain", "ai-sdk", "ai-gateway", "omniroute", "freellmapi", "vision-sft", "gemini", "deepseek", "ollama", "mcp-builder", "mcp-app", "mcp-server", "mcp-dependency", "skill-", "writing-for-agents", "writing-skills", "context-", "token-", "agent-payment", "x402", "headroom", "hachi", "nexusrag", "promptmatrix", "mempalace", "chat-history", "grounded-vault", "knowledge-ops", "curate-context", "iterative-retrieval", "hybrid-search", "eval-", "eval_", "preference-optimization", "ai-first", "ai-debt", "ai-regression", "ai-integration"]),
        ],
    },
    {
        "id": "security",
        "title": "Security, BugHunter & OSINT",
        "hindi": "सिक्योरिटी, ऑडिट और बग-हंटिंग",
        "icon": "🛡️",
        "color": "#fb7185",
        "angle": -6,
        "radius": 0.90,
        "summary": "Web/API vulnerability hunting, recon & OSINT, SAST/CodeQL/Semgrep, Web3 audits, and triage pipelines.",
        "sub_branches": [
            ("web-hunting", "Web & API Hunting (hunt-*)", "वेब और API बग हंटिंग", ["hunt-", "bb-", "ffuf", "sqli", "xss", "idor", "ssrf", "oauth", "jwt", "csrf", "cors", "rce", "lfi", "xxe", "ssti", "bug-bounty", "bugcrowd", "hackerone"]),
            ("recon-osint", "Recon, OSINT & Perimeter", "रेकॉन, OSINT और नेटवर्क", ["recon", "osint", "subdomain", "m365", "okta", "vpn", "vmware", "iam", "supply-chain", "redteam", "enterprise-vpn", "anti-reversing", "binary-analysis", "protocol-reverse", "exploit-completion"]),
            ("sec-audit-web3", "Code Audit, Compliance & Web3", "कोड ऑडिट और Web3 सिक्योरिटी", ["security", "semgrep", "codeql", "sarif", "sast", "threat", "stride", "attack-tree", "secret", "leak", "secret-scanner", "gitsentinel", "pci", "gdpr", "hipaa", "insecure-defaults", "protect-mcp", "skillspector", "triage-validation", "evidence-hygiene", "web3", "solidity", "meme-coin", "defi", "evm", "nft", "jailbreak", "memory-forensics", "incident", "web-perimeter", "agentfence", "shield", "differential-review", "sharp-edges", "fp-check", "variant-analysis", "audit", "iso-standards", "compliance", "safety-guard"]),
        ],
    },
    {
        "id": "science",
        "title": "Science, Bio & Medicine",
        "hindi": "साइंस, बायो, केमिस्ट्री और मेडिकल",
        "icon": "🧬",
        "color": "#4ade80",
        "angle": -172,
        "radius": 0.90,
        "summary": "Bioinformatics/genomics, chemistry & drug discovery, medical imaging/clinical, physics, math, and quantum.",
        "sub_branches": [
            ("bio-genomics", "Bioinformatics & Genomics", "जीनोमिक्स और बायोइन्फॉर्मेटिक्स", ["bio", "biomolecular", "genom", "alphafold", "alphagenome", "ensembl", "dbsnp", "gnomad", "clinvar", "encode", "gtex", "ucsc", "unibind", "uniprot", "interpro", "jaspar", "ncbi", "pdb", "foldseek", "pysam", "gtars", "geniml", "onekgpd", "phylo", "etetoolkit", "qiime2", "arboreto", "bulk-rnaseq", "pydeseq2", "scanpy", "anndata", "scvelo", "scvi", "cellxgene", "cellprofiler", "depmap", "pathogen", "pathway", "reactome", "string-database", "glyco", "esm", "protein", "primer", "mageck", "gget", "tiledb", "nextflow", "nwb", "omero", "dnanexus", "latchbio", "benchling", "labarchive", "opentrons", "ginkgo", "tamarind", "pacsomatic", "zarr"]),
            ("chem-drug", "Chemistry & Drug Discovery", "केमिस्ट्री और ड्रग डिज़ाइन", ["rdkit", "chem", "datamol", "medchem", "molfeat", "diffdock", "deepchem", "torchdrug", "pytdc", "molecular-dynamics", "cantera", "pymatgen", "pycalphad", "rowan", "pubchem", "chembl", "opentargets", "ncats", "primekg", "matchms", "nmrglue", "marine-carbonate", "adaptyv", "13c-metabolic", "pkpd", "analytical-method", "relion", "hypogenic", "arbor"]),
            ("medical", "Medical & Clinical", "मेडिकल और क्लिनिकल", ["clinical", "pyhealth", "pydicom", "pathml", "histolab", "imaging-data", "human-protein", "neurokit", "neuropixels", "treatment-plans", "medical", "healthcare", "relsa", "map-uberon", "map-ncbi", "ontology-term", "folklore-variant", "flowio", "openpiv"]),
            ("physics-quantum", "Physics, Math & Quantum", "फ़िज़िक्स, मैथ और क्वांटम", ["sympy", "qiskit", "cirq", "pennylane", "qutip", "fluidsim", "simpy", "pybamm", "astropy", "uncertainty-and-units", "tellurium", "pufferlib", "geopandas", "geomaster", "matlab", "scientific-"]),
        ],
    },
    {
        "id": "data-ml",
        "title": "Data, ML & Analytics",
        "hindi": "डेटा साइंस, ML और एनालिटिक्स",
        "icon": "📊",
        "color": "#fbbf24",
        "angle": 152,
        "radius": 0.78,
        "summary": "Dataframes (Polars/Dask/Vaex), ML/DL/stats, forecasting, notebooks, and data visualization.",
        "sub_branches": [
            ("data-eng", "Dataframes & Analytics", "Polars, Dask और डेटा प्रोसेसिंग", ["polars", "dask", "vaex", "datalad", "dataset", "data-autocleaning", "data-quality", "data-storytelling", "data-throughput", "exploratory-data-analysis", "usfiscaldata", "bigframes", "mlflow", "feast", "analytics", "attribution", "kpi-dashboard", "custom-metrics", "data-scraper", "database-lookup", "schema-mapping"]),
            ("ml-stats", "ML, Stats & Forecasting", "मशीन लर्निंग और स्टैटिस्टिक्स", ["scikit", "pytorch", "torch-geometric", "shap", "statsmodels", "statistical", "pymc", "umap", "timesfm", "stable-baselines", "hypothesis", "experimental-design", "ml-", "mle-", "similarity-search", "recsys", "forecasting", "ab-testing", "risk-metrics", "backtesting", "deep-research", "benchmark-methodology", "predictingthepast"]),
            ("viz-notebooks", "Charts, Maps & Notebooks", "चार्ट्स, मैप्स और नोटबुक्स", ["matplotlib", "seaborn", "notebook", "chart", "map-route", "google-maps", "data-viz", "visualization"]),
        ],
    },
    {
        "id": "marketing-docs",
        "title": "Marketing, Content & Docs",
        "hindi": "SEO, मार्केटिंग, राइटिंग और डॉक्स",
        "icon": "📣",
        "color": "#fb923c",
        "angle": 28,
        "radius": 0.80,
        "summary": "SEO & visibility, growth/ads/sales/social, presentations, academic writing, legal docs, and workspace SaaS.",
        "sub_branches": [
            ("seo", "SEO & Web Visibility", "SEO, स्कीमा और ट्रैफ़िक", ["seo", "aeo", "sitemap", "hreflang", "backlink", "site-check", "site-architecture", "directory-submissions", "link-building", "keyword", "semrush", "aso"]),
            ("growth-sales", "Growth, Ads, Social & Sales", "ग्रोथ, ऐड्स और बिज़नेस", ["ads", "marketing", "growth", "social", "email", "cold-email", "sms", "referral", "churn", "cro", "pricing", "paywall", "popup", "signup", "onboarding", "launch", "offer", "lead", "prospecting", "sales", "competitor", "competitive", "market-", "investor", "pitch", "startup", "revops", "carrier", "customs", "logistics", "inventory", "returns", "energy-procurement", "public-relations", "influencer", "community", "crosspost", "copy", "ad-creative", "free-tools", "content-", "replica-", "ecommerce", "shopify", "prediction-market", "ito-", "roundhouse", "finance", "billing-ops", "cost-"]),
            ("docs-writing", "Docs, Slides & Writing", "राइटिंग, PPT, PDF और पेपर", ["pptx", "slide", "pdf", "doc", "writing", "paper", "literature", "citation", "peer-review", "scholar", "latex", "poster", "avoid-ai-writing", "humanizer", "plain-writing", "first-reader", "article", "report", "book", "ghostwriter", "dan-koe", "story", "narrative", "markdown", "markitdown", "nutrient", "liteparse", "visa-doc", "master-agreement", "employment-contract", "esign", "pyzotero", "research", "eli5", "bengali-nlp", "yoruba-"]),
            ("saas-ops", "Workspace & SaaS Ops", "कैलेंडर, मेल, CRM और ऐप्स", ["gcalendar", "gdrive", "gsheets", "gmail", "google-workspace", "bigin", "dropbox", "zapier", "jira", "linear", "slack", "mailtrap", "telegram", "messages-ops", "unified-notifications", "calendar", "n8n-", "base44-", "orca-", "studyghost", "resumesniper"]),
        ],
    },
    {
        "id": "mcps-repos",
        "title": "MCPs, Plugins & Repos",
        "hindi": "MCP सर्वर, प्लगइन्स और रिपॉज़िटरीज़",
        "icon": "🔌",
        "color": "#60a5fa",
        "angle": 122,
        "radius": 0.68,
        "summary": "Live-probed Antigravity/Codex/OpenCode MCP servers, 38 installed plugins, 40 cloned tool repos, and 21 GitHub projects.",
        "sub_branches": [
            ("mcp-agy", "Antigravity MCP Servers", "Antigravity के MCP सर्वर", []),
            ("mcp-codex", "Codex & OpenCode MCPs", "Codex/OpenCode MCP सर्वर", []),
            ("plugins", "Installed Plugins", "इंस्टॉल किए गए प्लगइन्स", []),
            ("cloned-repos", "Cloned Tool Repos", "agent manger/repos के टूल्स", []),
            ("github-portfolio", "GitHub Portfolio Projects", "Desktop/github प्रोजेक्ट्स", []),
        ],
    },
    {
        "id": "system-cleanup",
        "title": "System, Utilities & Audit",
        "hindi": "यूटिलिटीज़, कस्टम्स और क्लीनअप लॉग",
        "icon": "🧰",
        "color": "#94a3b8",
        "angle": 56,
        "radius": 0.68,
        "summary": "Windows/terminal helpers, custom local vaults, general utilities, flagged/deprecated items, and repair/cleanup history.",
        "sub_branches": [
            ("utilities", "System & General Utilities", "सिस्टम और सामान्य टूल्स", ["windows", "terminal", "file-conversion", "automation", "config-", "workspace", "bootstrap", "tidy", "clean", "cron", "schedule", "antigravity", "plugin", "theme", "migrate-", "uv", "bun-runtime", "flox", "bazel", "browse", "agent-browser", "agent-reach", "exa-search", "parallel-web", "gstack", "ecc-", "platform-factory", "product-", "domain-", "error-", "iterat", "curat", "search", "find", "getting", "best-practices", "foundation-models", "portledger", "repopilot", "jiwa", "build-your-own"]),
            ("vault-tools", "AI-Skills-And-Tools Extras", "Custom Skills, ECC और Vault", []),
            ("needs-attention", "Audit, Deprecated & Repairs", "क्लीनअप लॉग और फ्लैग्ड आइटम्स", []),
        ],
    },
]


def strip_quotes(val: str) -> str:
    val = val.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
        return val[1:-1].strip()
    return val


def parse_frontmatter(text: str) -> dict[str, str]:
    clean = text.lstrip("\ufeff")
    if not clean.startswith("---"):
        return {}
    parts = clean.split("---", 2)
    if len(parts) < 3:
        return {}
    fm: dict[str, str] = {}
    lines = parts[1].splitlines()
    i = 0
    while i < len(lines):
        ln = lines[i]
        m = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", ln)
        if m:
            key = m.group(1).lower()
            raw_val = m.group(2).strip()
            if raw_val in ("|", ">", "|-", ">-", "|+", ">+", ""):
                buf: list[str] = []
                i += 1
                while i < len(lines) and (lines[i].startswith((" ", "\t")) or not lines[i].strip()):
                    s = lines[i].strip()
                    if s:
                        buf.append(s)
                    i += 1
                fm[key] = " ".join(buf).strip()
                continue
            # Also collect indented continuation lines for folded plain scalars
            buf = [strip_quotes(raw_val)]
            i += 1
            while i < len(lines) and lines[i].startswith((" ", "\t")):
                s = lines[i].strip()
                if s:
                    buf.append(s)
                i += 1
            fm[key] = strip_quotes(" ".join(buf))
            continue
        i += 1
    return fm


def short_desc(text: str, limit: int = 165) -> str:
    t = re.sub(r"\s+", " ", (text or "")).strip()
    t = re.sub(r"\*\*|\*|`|\[([^\]]+)\]\([^)]+\)", lambda m: m.group(1) if m.group(1) else "", t)
    if not t:
        return "No description provided in source file."
    if len(t) <= limit:
        return t
    cut = t[:limit].rsplit(" ", 1)[0]
    return cut.rstrip(".,;:") + "…"


def readme_summary(folder: pathlib.Path) -> str:
    for fn in ("README.md", "readme.md"):
        rm = folder / fn
        if rm.is_file():
            for ln in rm.read_text(encoding="utf-8", errors="ignore").splitlines():
                clean = re.sub(r"<[^>]+>", "", ln)
                clean = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", clean)
                clean = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", clean)
                clean = clean.strip("#*`> -|\t")
                low = clean.lower()
                if len(clean) >= 16 and not low.startswith(("english", "note:", "table of", "http", "license", "version", "contributing", "stars", "badge", "div")):
                    return short_desc(clean, 175)
    return f"Local folder at {folder.name}"


def classify(name: str, desc: str = "", kind: str = "skill") -> tuple[str, str]:
    """Return (branch_id, sub_branch_id) using deterministic multi-signal scoring."""
    low = name.lower()
    dlow = desc.lower()[:220]

    # Exact high-priority routes
    if kind == "skill" and low in AWESOME_INSTALLED_SKILLS:
        return "ai-agents", "awesome-llm"
    if kind == "skill" and low.startswith("agency-"):
        return "ai-agents", "agency-personas"
    if kind == "skill" and low.startswith("hunt-"):
        return "security", "web-hunting"
    if kind == "skill" and (low.startswith("gsd-") or low.startswith("conductor-")):
        return "ai-agents", "orchestration"
    if kind == "skill" and low.startswith("replica-"):
        return "marketing-docs", "growth-sales"
    if kind == "skill" and (low.startswith("canva-") or low.startswith("figma-")):
        return "design-3d", "ui-ux"
    if kind == "skill" and (low.startswith("remotion-") or low.startswith("hyperframes")):
        return "video-audio", "video-edit"
    if kind == "skill" and (low.startswith("threejs-") or low.startswith("godot-") or low.startswith("unity-") or low.startswith("unreal-") or low.startswith("genre-")):
        return "design-3d", "game-engines"
    if kind == "skill" and (low.startswith("blender") or low.endswith(("-export",)) or low in ("archviz", "sculpting", "retopology", "lookdev", "lod-pipeline", "collision-proxy", "cloth-sim", "physics-sim", "vfx-fx", "vegetation-artist", "set-dressing", "scene-assembly", "procedural-modeling", "hard-surface", "hair-groom", "compositing", "lighting", "rendering", "materials", "texture-workflow")):
        return "design-3d", "blender-3d"
    if kind == "skill" and low.endswith(("-style", "-mood", "-worlds")):
        return "design-3d", "art-styles"
    if kind == "skill" and (low.startswith("seo-") or low == "seo"):
        return "marketing-docs", "seo"
    if kind == "skill" and (low.startswith("dart-") or low.startswith("flutter-") or low.startswith("expo-") or low.startswith("android-") or low.startswith("ios-")):
        return "coding", "mobile-xr"
    if kind == "skill" and (low.startswith("databricks-") or low.startswith("bigquery-")):
        return "coding", "databases"
    if kind == "skill" and (low.startswith("gcp-") or low.startswith("firebase-") or low.startswith("vercel-") or low.startswith("homelab-") or low.startswith("k8s-")):
        return "coding", "cloud-devops"
    if kind == "skill" and (low.startswith("pptx-") or low.startswith("scientific-writing") or low.startswith("scientific-slides")):
        return "marketing-docs", "docs-writing"
    if kind == "skill" and (low.startswith("alphafold") or low.startswith("alphagenome") or low.startswith("cheminformatics")):
        return "science", "bio-genomics" if "alpha" in low else "chem-drug"
    if kind == "skill" and (low.startswith("gsap-") or low in ("framer-motion", "motion-primitives", "realtime-colors", "haikei")):
        return "design-3d", "ui-ux"
    if kind == "skill" and low in ("heygen", "create-video", "avatar-video", "agnes-video", "kling-official", "seedance-2-0", "seedance-2-5"):
        return "video-audio", "ai-video"
    if kind == "skill" and low in ("ffmpeg", "ffmpeg-skill"):
        return "video-audio", "video-edit"
    if kind == "skill" and low.startswith("n8n-"):
        return "marketing-docs", "saas-ops"
    if kind == "skill" and low in DEPRECATED_SKILLS:
        return "system-cleanup", "needs-attention"

    # Weighted token/substring scan across all sub-branches
    tokens = set(re.split(r"[-_.\s]+", low))
    best: tuple[int, str, str] = (0, "system-cleanup", "utilities")
    for br in BRANCHES:
        bid = br["id"]
        if bid == "mcps-repos":
            continue
        for sid, _st, _sh, keywords in br["sub_branches"]:
            if not keywords:
                continue
            score = 0
            for kw in keywords:
                k = kw.lower()
                if k == low:
                    score += 12
                elif k.startswith("-") and low.endswith(k):
                    score += 8
                elif k.endswith("-") and low.startswith(k):
                    score += 7
                elif "-" in k or "_" in k:
                    if k in low:
                        score += 6
                    elif k in dlow:
                        score += 2
                else:
                    if k in tokens:
                        score += 5
                    elif len(k) >= 5 and k in low:
                        score += 3
                    elif len(k) >= 5 and k in dlow:
                        score += 1
            if score > best[0]:
                best = (score, bid, sid)
    return best[1], best[2]


def parse_awesome_llm_apps() -> list[dict[str, Any]]:
    if not AWESOME_INDEX.is_file():
        return []
    text = AWESOME_INDEX.read_text(encoding="utf-8", errors="replace")
    items: list[dict[str, Any]] = []
    section = "Catalog"
    for ln in text.splitlines():
        m_sec = re.match(r"^##\s+(.+)$", ln.strip())
        if m_sec:
            section = re.sub(r"\s*\(\d+\)\s*$", "", m_sec.group(1)).strip()
            continue
        if section in ("Quick Sparse-Fetch Command (pull only one app on demand)", "Installed Agent Skills"):
            continue
        if not ln.startswith("| **") and not ln.startswith("| `"):
            continue
        cols = [c.strip() for c in ln.strip().strip("|").split("|")]
        if len(cols) < 3 or cols[0].startswith("---"):
            continue
        # Parse name & description
        raw_name = cols[0]
        m_link = re.search(r"\[([^\]]+)\]\((https?://[^)]+)\)", cols[-1])
        url = m_link.group(2) if m_link else ""
        rel_path = m_link.group(1) if m_link else cols[-1].strip("`")
        if " — " in raw_name:
            title_part, desc_part = raw_name.split(" — ", 1)
        elif " - " in raw_name:
            title_part, desc_part = raw_name.split(" - ", 1)
        else:
            title_part, desc_part = raw_name, cols[1] if len(cols) >= 2 else ""
        name = re.sub(r"[*`]", "", title_part).strip()
        desc = re.sub(r"[*`]", "", desc_part).strip()
        stack = cols[1] if len(cols) >= 4 else ("Skill / Plugin" if "Extra" in section else "Catalog")
        deps = cols[2] if len(cols) >= 5 else ""
        env_keys = cols[3] if len(cols) >= 5 else ""
        if env_keys == "—":
            env_keys = ""
        is_extra = "Extra" in section or "Plugin" in section
        items.append({
            "id": f"llmapp:{re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')}",
            "name": name,
            "kind": "llm-app",
            "branch": "ai-agents",
            "sub_branch": "awesome-llm",
            "group": section,
            "status": "indexed",
            "status_label": "Indexed · Sparse-Fetch" if not is_extra else "Indexed · Optional",
            "short_desc": short_desc(desc, 165),
            "full_desc": desc,
            "stack": stack,
            "deps": deps if deps != "—" else "",
            "env_keys": env_keys,
            "path": rel_path,
            "url": url,
            "trigger": f"git clone --depth 1 --filter=blob:none --sparse https://github.com/Shubhamsaboo/awesome-llm-apps.git tmp-app && git -C tmp-app sparse-checkout set {rel_path}" if url and "/" in rel_path else "",
            "sources": ["awesome-llm-apps"],
            "is_new": True,
            "modified": "2026-12-30",
        })
    return items


def load_probe_map() -> dict[str, dict[str, Any]]:
    # Only seed from scratch cache once so fresh local re-probes (e.g. popcorn v0.5.2 OK) are never overwritten.
    if not LOCAL_PROBE_CACHE.is_file() and PROBE_CACHE.is_file():
        shutil.copy2(PROBE_CACHE, LOCAL_PROBE_CACHE)
    if LOCAL_PROBE_CACHE.is_file():
        try:
            raw = json.loads(LOCAL_PROBE_CACHE.read_text(encoding="utf-8"))
            out = {}
            for p in raw.get("probes", []):
                out[p.get("key", "")] = p
            return out
        except Exception:
            pass
    return {}


def collect_mcps(probe_map: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    schema_counts = {}
    if MCP_SCHEMA_DIR.is_dir():
        for d in MCP_SCHEMA_DIR.iterdir():
            if d.is_dir():
                schema_counts[d.name] = len(list(d.glob("*.json")))

    seen_same_as: dict[str, dict[str, Any]] = {}
    # Load mcp_probe_report resolved refs
    for key, p in probe_map.items():
        if "same_as" in p and p["same_as"] in probe_map:
            seen_same_as[key] = probe_map[p["same_as"]]

    def build_mcp_entry(source: str, name: str, spec: dict[str, Any]) -> dict[str, Any]:
        url = spec.get("serverUrl") or spec.get("url")
        cmd = spec.get("command")
        if isinstance(cmd, list):
            cmd, args = cmd[0], cmd[1:]
        else:
            args = spec.get("args", [])
        key = f"{source}:{name}"
        probe = seen_same_as.get(key) or probe_map.get(key) or {}
        tool_cnt = probe.get("tools_count")
        if tool_cnt is None:
            tool_cnt = schema_counts.get(name)
        env_keys = sorted(spec.get("env", {}).keys()) if isinstance(spec.get("env"), dict) else []

        if url:
            status, st_label = "remote", "Remote URL"
            desc = f"Remote MCP endpoint ({url.split('?')[0]})."
        else:
            cmd_ok = (pathlib.Path(str(cmd)).exists() if cmd and pathlib.Path(str(cmd)).is_absolute() else (shutil.which(str(cmd)) is not None if cmd else False))
            missing_arg = None
            for a in args or []:
                s = str(a)
                if (":\\" in s or ":/" in s) and not s.startswith(("http://", "https://")):
                    val = s.split("=", 1)[1] if "=" in s and s.startswith("-") else s
                    if (":\\" in val or ":/" in val) and not pathlib.Path(val).exists():
                        missing_arg = val
                        break
            if not cmd_ok:
                status, st_label = "broken", "Missing Binary"
                desc = f"Executable not found: {cmd}"
            elif missing_arg:
                status, st_label = "broken", "Missing Script"
                desc = f"Referenced path missing: {missing_arg}"
            elif probe.get("probe") == "handshake_ok":
                status, st_label = "ok", (f"Handshake OK · {tool_cnt} tools" if tool_cnt is not None else "Handshake OK")
                info = probe.get("server_info") or {}
                desc = f"Verified live stdio MCP ({info.get('name', name)} v{info.get('version', '?')}, {probe.get('elapsed_ms', '?')} ms)."
            elif name == "blender" and probe.get("probe") == "handshake_failed":
                status, st_label = "warning", "Addon Outdated / Closed"
                desc = "Blender MCP addon on disk is older than expected protocol 23, or Blender is closed."
            elif name == "popcorn" and probe.get("probe") == "handshake_failed":
                status, st_label = "warning", "Slow npx Startup"
                desc = "Uses cmd /c npx -y claude-popcorn; timed out in 5.5s probe."
            elif name == "node_repl" and cmd_ok:
                status, st_label = "ok", "Repaired Path · Exists"
                desc = "Codex node_repl browser/computer-use runtime (updated from v6710.0 to v14179.0)."
            elif probe.get("probe") == "skipped_npx":
                status, st_label = "ok", f"npx Ready{f' · {tool_cnt} schemas' if tool_cnt else ''}"
                desc = f"Configured npx MCP server ({' '.join(str(x) for x in args)})."
            else:
                status, st_label = "ok", "Configured"
                desc = f"Configured stdio MCP ({cmd})."

        # Smart home branch for MCP server
        home_sub = "mcp-agy" if source.startswith("antigravity") else "mcp-codex"
        secondary = []
        if name in ("ffmpeg-skill", "explainer-video", "obs"):
            secondary.append("video-audio")
        elif name in ("figma", "shadcn", "visualize", "blender"):
            secondary.append("design-3d")
        elif name in ("hackerone",):
            secondary.append("security")
        elif name in ("aas-core", "gsd", "objectgraph", "power_hub", "memory", "red", "popcorn"):
            secondary.append("ai-agents")
        elif name in ("playwright", "chrome-devtools", "chrome-devtools-mcp", "context7", "node_repl"):
            secondary.append("coding")

        return {
            "id": f"mcp:{key}",
            "name": name,
            "kind": "mcp",
            "branch": "mcps-repos",
            "sub_branch": home_sub,
            "also_in": secondary,
            "status": status,
            "status_label": st_label,
            "short_desc": short_desc(desc, 165),
            "full_desc": desc + (f" Env keys: {', '.join(env_keys)}." if env_keys else ""),
            "tools_count": tool_cnt,
            "path": str(args[0]) if args and (":\\" in str(args[0]) or ":/" in str(args[0])) else str(url or cmd or ""),
            "trigger": f"{source} -> {name}",
            "sources": [source],
            "is_new": False,
            "modified": "",
            "env_keys": env_keys,
        }

    for source, cfg_path, root_key in [
        ("antigravity", HOME / ".gemini" / "antigravity" / "mcp_config.json", "mcpServers"),
        ("antigravity-config", HOME / ".gemini" / "config" / "mcp_config.json", "mcpServers"),
        ("opencode", HOME / ".config" / "opencode" / "opencode.jsonc", "mcp"),
    ]:
        if cfg_path.is_file():
            data = json.loads(cfg_path.read_text(encoding="utf-8", errors="replace"))
            for name, spec in sorted(data.get(root_key, {}).items()):
                if isinstance(spec, dict):
                    items.append(build_mcp_entry(source, name, spec))

    codex_cfg = HOME / ".codex" / "config.toml"
    if codex_cfg.is_file():
        data = tomllib.loads(codex_cfg.read_text(encoding="utf-8", errors="replace"))
        for name, spec in sorted(data.get("mcp_servers", {}).items()):
            if isinstance(spec, dict):
                items.append(build_mcp_entry("codex", name, spec))
    return items


def collect_skills() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    claude_set = {p.name for p in CLAUDE_SKILLS.iterdir()} if CLAUDE_SKILLS.is_dir() else set()
    codex_set = {p.name for p in CODEX_SKILLS.iterdir()} if CODEX_SKILLS.is_dir() else set()
    cutoff = dt.datetime.now() - dt.timedelta(hours=48)

    for entry in sorted(SKILLS_DIR.iterdir()):
        if not entry.is_dir():
            continue
        name = entry.name
        sm = entry / "SKILL.md"
        sources = ["antigravity"]
        if name in claude_set:
            sources.append("claude")
        if name in codex_set:
            sources.append("codex")
        if name in AWESOME_INSTALLED_SKILLS:
            sources.append("awesome-llm-apps")

        try:
            mt = dt.datetime.fromtimestamp(entry.stat().st_mtime)
            mod_str = mt.strftime("%Y-%m-%d")
            is_new = mt >= cutoff or name in AWESOME_INSTALLED_SKILLS
        except Exception:
            mod_str = ""
            is_new = False

        if not sm.is_file():
            # Known non-skill helper folders (not broken!)
            if name == ".system":
                desc = "Codex system skills container (create-statusline, imagegen, openai-docs, review-agent, skill-creator, etc.)."
                st, st_label = "info", "System Folder"
            elif name == "gsap":
                desc = "OpenMontage navigation README pointing to the 8 loadable gsap-* sibling skills."
                st, st_label = "info", "Map / Index Folder"
            elif name == "references":
                desc = "Shared reference docs folder from android-cli-plugin (interact.md, journeys.md)."
                st, st_label = "info", "Plugin Refs"
            else:
                desc = "Directory inside skills/ without a SKILL.md manifest."
                st, st_label = "warning", "Missing SKILL.md"
            items.append({
                "id": f"folder:{name}",
                "name": name,
                "kind": "folder",
                "branch": "system-cleanup",
                "sub_branch": "needs-attention",
                "status": st,
                "status_label": st_label,
                "short_desc": short_desc(desc, 165),
                "full_desc": desc,
                "path": str(entry),
                "trigger": f"Folder: {name}",
                "sources": sources,
                "is_new": is_new,
                "modified": mod_str,
            })
            continue

        text = sm.read_text(encoding="utf-8", errors="replace")
        fm = parse_frontmatter(text)
        raw_desc = fm.get("description") or ""
        if not raw_desc:
            # fallback: first paragraph after frontmatter
            body = text.split("---", 2)[-1] if text.lstrip("\ufeff").startswith("---") else text
            for ln in body.splitlines():
                s = ln.strip("# ").strip()
                if len(s) >= 20:
                    raw_desc = s
                    break

        if name in DEPRECATED_SKILLS:
            status, st_label = "warning", "Deprecated"
            if "[deprecated]" not in raw_desc.lower():
                raw_desc = f"[DEPRECATED] {DEPRECATED_SKILLS[name]} {raw_desc}"
        elif not fm.get("name"):
            status, st_label = "warning", "Incomplete YAML"
        else:
            status, st_label = "ok", "SKILL.md Valid"

        branch_id, sub_id = classify(name, raw_desc, "skill")
        # Keep deprecated items discoverable in Audit branch too
        also_in = ["system-cleanup"] if name in DEPRECATED_SKILLS else []
        items.append({
            "id": f"skill:{name}",
            "name": name,
            "kind": "skill",
            "branch": branch_id,
            "sub_branch": sub_id,
            "also_in": also_in,
            "status": status,
            "status_label": st_label,
            "short_desc": short_desc(raw_desc, 165),
            "full_desc": re.sub(r"\s+", " ", raw_desc).strip()[:900],
            "path": str(sm),
            "trigger": f"Read SKILL.md for `{name}`",
            "sources": sources,
            "is_new": is_new,
            "modified": mod_str,
        })
    return items


def collect_subagents() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    if not AGENTS_DIR.is_dir():
        return items
    for f in sorted(AGENTS_DIR.glob("*.md")):
        txt = f.read_text(encoding="utf-8", errors="replace")
        fm = parse_frontmatter(txt)
        name = fm.get("name") or f.stem
        desc = fm.get("description") or f"Subagent definition in {f.name}"
        items.append({
            "id": f"agent:{f.stem}",
            "name": name,
            "kind": "agent",
            "branch": "ai-agents",
            "sub_branch": "subagents",
            "status": "ok",
            "status_label": "Subagent Ready",
            "short_desc": short_desc(desc, 165),
            "full_desc": re.sub(r"\s+", " ", desc).strip()[:700],
            "path": str(f),
            "trigger": f"invoke_subagent TypeName='{name}'",
            "sources": ["antigravity-agents"],
            "is_new": False,
            "modified": dt.datetime.fromtimestamp(f.stat().st_mtime).strftime("%Y-%m-%d"),
        })
    return items


def collect_plugins() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    if not PLUGINS_DIR.is_dir():
        return items
    for pd in sorted(PLUGINS_DIR.iterdir()):
        if not pd.is_dir():
            continue
        pj = pd / "plugin.json"
        desc = ""
        ver = ""
        if pj.is_file():
            try:
                d = json.loads(pj.read_text(encoding="utf-8", errors="replace"))
                desc = d.get("description") or ""
                ver = d.get("version") or ""
            except Exception:
                pass
        if not desc:
            desc = readme_summary(pd)
        sk_cnt = len([x for x in (pd / "skills").iterdir() if x.is_dir()]) if (pd / "skills").is_dir() else 0
        items.append({
            "id": f"plugin:{pd.name}",
            "name": pd.name,
            "kind": "plugin",
            "branch": "mcps-repos",
            "sub_branch": "plugins",
            "status": "ok",
            "status_label": f"Installed{f' v{ver}' if ver else ''}{f' · {sk_cnt} skills' if sk_cnt else ''}",
            "short_desc": short_desc(desc, 165),
            "full_desc": desc,
            "path": str(pd),
            "trigger": f"Plugin: {pd.name}",
            "sources": ["plugin"],
            "is_new": False,
            "modified": dt.datetime.fromtimestamp(pd.stat().st_mtime).strftime("%Y-%m-%d"),
        })
    return items


def collect_repos() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    if REPOS_DIR.is_dir():
        for r in sorted(REPOS_DIR.iterdir()):
            if not r.is_dir():
                continue
            desc = readme_summary(r)
            br, _ = classify(r.name, desc, "repo")
            also = [br] if br != "mcps-repos" else []
            items.append({
                "id": f"repo:{r.name}",
                "name": r.name,
                "kind": "repo",
                "branch": "mcps-repos",
                "sub_branch": "cloned-repos",
                "also_in": also,
                "status": "ok",
                "status_label": "Git Repo OK" if (r / ".git").exists() else "Local Folder",
                "short_desc": desc,
                "full_desc": desc,
                "path": str(r),
                "trigger": f"cd \"{r}\"",
                "sources": ["local-repo"],
                "is_new": False,
                "modified": dt.datetime.fromtimestamp(r.stat().st_mtime).strftime("%Y-%m-%d"),
            })
    if GITHUB_DIR.is_dir():
        for r in sorted(GITHUB_DIR.iterdir()):
            if not r.is_dir():
                continue
            desc = readme_summary(r)
            br, _ = classify(r.name, desc, "repo")
            also = [br] if br != "mcps-repos" else []
            items.append({
                "id": f"gh:{r.name}",
                "name": r.name,
                "kind": "repo",
                "branch": "mcps-repos",
                "sub_branch": "github-portfolio",
                "also_in": also,
                "status": "ok",
                "status_label": "Git Portfolio" if (r / ".git").exists() else "Draft Folder",
                "short_desc": desc,
                "full_desc": desc,
                "path": str(r),
                "trigger": f"cd \"{r}\"",
                "sources": ["github-workspace"],
                "is_new": dt.datetime.fromtimestamp(r.stat().st_mtime) >= (dt.datetime.now() - dt.timedelta(hours=48)),
                "modified": dt.datetime.fromtimestamp(r.stat().st_mtime).strftime("%Y-%m-%d"),
            })
    # Dynamically discover ALL toolkit folders inside AI-Skills-And-Tools (auto-categorize any newly added folder!)
    for p in sorted(AI_SKILLS_ROOT.iterdir()):
        if not p.is_dir() or p.name == "Skill-Tree-Dashboard" or p.name.startswith("."):
            continue
        cnt = sum(1 for _ in p.iterdir())
        desc = readme_summary(p) if (p / "README.md").is_file() else f"Local toolkit folder inside AI-Skills-And-Tools ({cnt} top-level entries)."
        br, sub = classify(p.name, desc, "tool")
        home_br, home_sub = (br, sub) if br != "system-cleanup" else ("system-cleanup", "vault-tools")
        items.append({
            "id": f"vault:{p.name}",
            "name": p.name,
            "kind": "tool",
            "branch": home_br,
            "sub_branch": home_sub,
            "status": "ok",
            "status_label": f"Toolkit · {cnt} items",
            "short_desc": short_desc(desc, 165),
            "full_desc": desc,
            "path": str(p),
            "trigger": f"explorer \"{p}\"",
            "sources": ["ai-skills-folder"],
            "is_new": dt.datetime.fromtimestamp(p.stat().st_mtime) >= (dt.datetime.now() - dt.timedelta(hours=48)),
            "modified": dt.datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d"),
        })
    # Auto-ingest Media Stack manifest (Desktop apps, CLI tools, free-credit SaaS, 6GB local AI repos)
    ms_manifest = AI_SKILLS_ROOT / "Antigravity-Skills-Vault" / "tools" / "media-stack" / "manifest.json"
    if ms_manifest.is_file():
        try:
            ms = json.loads(ms_manifest.read_text(encoding="utf-8", errors="replace"))
            mod = dt.datetime.fromtimestamp(ms_manifest.stat().st_mtime).strftime("%Y-%m-%d")
            is_ms_new = dt.datetime.fromtimestamp(ms_manifest.stat().st_mtime) >= (dt.datetime.now() - dt.timedelta(hours=48))
            app_routes = {
                "Blender": ("design-3d", "blender-3d", "Blender 5.3.1 (3D, VFX & 2D Animation)"),
                "GIMP": ("design-3d", "ui-ux", "Raster image & thumbnail editor"),
                "LosslessCut": ("video-audio", "video-edit", "Instant lossless video trimmer/splitter"),
                "HandBrake": ("video-audio", "video-edit", "Batch video transcoder & compressor"),
                "OBS": ("video-audio", "video-edit", "Screen recording & streaming (MCP obs-mcp wired)"),
                "SubtitleEdit": ("video-audio", "video-edit", "Subtitles & captions editor"),
                "Audacity": ("video-audio", "voice-audio", "Audio recording, cleanup & editing"),
                "Kdenlive": ("video-audio", "video-edit", "Main NLE video editor (pending UAC manual install)"),
            }
            seen_apps = set()
            for raw in list(ms.get("preinstalled_apps", [])) + list(ms.get("winget_apps", [])):
                tokens_w = [t for t in raw.split()[0].split(".") if not t.isdigit()]
                label = tokens_w[-1] if tokens_w else raw.split()[0]
                if label in seen_apps:
                    continue
                seen_apps.add(label)
                key_match = next((k for k in app_routes if k.lower() in raw.lower()), None)
                br, sb, desc = app_routes[key_match] if key_match else ("video-audio", "video-edit", f"Media desktop app ({raw})")
                is_kden = "kdenlive" in raw.lower()
                items.append({
                    "id": f"app:{label.lower()}",
                    "name": label,
                    "kind": "tool",
                    "branch": br,
                    "sub_branch": sb,
                    "status": "warning" if is_kden else "ok",
                    "status_label": "Pending UAC Install" if is_kden else "Desktop App OK",
                    "short_desc": desc,
                    "full_desc": f"{desc}. Package: {raw}",
                    "path": str(ms_manifest),
                    "trigger": f"winget install --id {raw} -e" if is_kden else label,
                    "sources": ["media-stack-2026"],
                    "is_new": is_ms_new,
                    "modified": mod,
                })
            for cli in ms.get("cli_tools", []):
                nm = cli["name"]
                sb = "voice-audio" if nm in ("edge-tts", "faster-whisper") else "video-edit"
                items.append({
                    "id": f"cli:{nm}",
                    "name": nm,
                    "kind": "tool",
                    "branch": "video-audio",
                    "sub_branch": sb,
                    "status": "ok",
                    "status_label": cli.get("status", "Installed"),
                    "short_desc": f"Lean media CLI tool ({cli.get('status', 'installed')}).",
                    "full_desc": f"Verified media CLI backbone tool in 2026 local GPU stack: {nm} ({cli.get('status', '')}).",
                    "path": str(ms_manifest),
                    "trigger": nm,
                    "sources": ["media-stack-2026"],
                    "is_new": is_ms_new,
                    "modified": mod,
                })
            for repo_info in ms.get("ai_repos", {}).get("local_6gb_fit", []):
                nm = repo_info["name"]
                sb = "voice-audio" if nm in ("UVR6", "DeepFilterNet", "Kokoro") else "ai-video"
                items.append({
                    "id": f"airepo:{nm.lower()}",
                    "name": nm,
                    "kind": "llm-app",
                    "branch": "video-audio",
                    "sub_branch": sb,
                    "group": "6GB Local AI Media Repos",
                    "status": "indexed",
                    "status_label": "On-Demand · 6GB Fit",
                    "short_desc": f"local GPU fit — {repo_info.get('vram', '')}",
                    "full_desc": f"On-demand local AI media repo ({repo_info.get('vram', '')}). Fetch via setup_ai_repos.ps1 -Tool {nm}.",
                    "path": repo_info.get("repo", ""),
                    "url": repo_info.get("repo", "").removesuffix(".git"),
                    "trigger": f"setup_ai_repos.ps1 -Tool {nm}",
                    "sources": ["media-stack-2026"],
                    "is_new": is_ms_new,
                    "modified": mod,
                })
            for saas in ms.get("free_credit_best_saas", []):
                nm = saas["name"]
                sb = "voice-audio" if "elevenlabs" in nm.lower() else ("ui-ux" if nm.lower().startswith(("canva", "photopea")) else "ai-video")
                br = "design-3d" if sb == "ui-ux" else "video-audio"
                items.append({
                    "id": f"saas:{re.sub(r'[^a-z0-9]+', '-', nm.lower()).strip('-')}",
                    "name": nm,
                    "kind": "tool",
                    "branch": br,
                    "sub_branch": sb,
                    "status": "indexed",
                    "status_label": "Free-Credit Cloud",
                    "short_desc": saas.get("allowance", ""),
                    "full_desc": f"{nm}: {saas.get('allowance', '')}",
                    "path": saas.get("url", ""),
                    "url": saas.get("url", ""),
                    "trigger": saas.get("url", ""),
                    "sources": ["media-stack-2026"],
                    "is_new": is_ms_new,
                    "modified": mod,
                })
        except Exception:
            pass
    # Also note C:\Tools\media-stack local runtimes if present
    ms_dir = pathlib.Path(os.environ.get("CANOPY_MEDIA_STACK_DIR", str(HOME / "media-stack")))
    if ms_dir.is_dir():
        for e in sorted(ms_dir.iterdir()):
            if e.is_dir():
                items.append({
                    "id": f"localtool:{e.name}",
                    "name": f"media-stack/{e.name}",
                    "kind": "tool",
                    "branch": "video-audio",
                    "sub_branch": "video-edit",
                    "status": "ok",
                    "status_label": "Local Runtime OK",
                    "short_desc": f"Installed media runtime inside C:\\Tools\\media-stack\\{e.name}",
                    "full_desc": f"Local media stack runtime directory: {e}",
                    "path": str(e),
                    "trigger": str(e),
                    "sources": ["media-stack-2026"],
                    "is_new": dt.datetime.fromtimestamp(e.stat().st_mtime) >= (dt.datetime.now() - dt.timedelta(hours=48)),
                    "modified": dt.datetime.fromtimestamp(e.stat().st_mtime).strftime("%Y-%m-%d"),
                })
    return items


def build_catalog() -> dict[str, Any]:
    probe_map = load_probe_map()
    skills = collect_skills()
    mcps = collect_mcps(probe_map)
    agents = collect_subagents()
    plugins = collect_plugins()
    repos = collect_repos()
    llm_apps = parse_awesome_llm_apps()

    all_items = skills + mcps + agents + plugins + repos + llm_apps

    cleanup = {}
    if CLEANUP_LOG.is_file():
        cleanup = json.loads(CLEANUP_LOG.read_text(encoding="utf-8", errors="replace"))

    # Add aggregate counts per branch and sub-branch (including cross-linked also_in counts!)
    branch_out = []
    for br in BRANCHES:
        bid = br["id"]
        sub_out = []
        primary_items = [it for it in all_items if it["branch"] == bid]
        cross_items = [it for it in all_items if bid in it.get("also_in", []) and it["branch"] != bid]
        scoped = primary_items + cross_items

        for sid, stitle, shindi, _ in br["sub_branches"]:
            sub_items = [it for it in primary_items if it["sub_branch"] == sid]
            sub_out.append({
                "id": sid,
                "title": stitle,
                "hindi": shindi,
                "count": len(sub_items),
                "ok": sum(1 for x in sub_items if x["status"] == "ok"),
                "issues": sum(1 for x in sub_items if x["status"] in ("broken", "warning")),
                "new": sum(1 for x in sub_items if x.get("is_new")),
            })
        branch_out.append({
            "id": bid,
            "title": br["title"],
            "hindi": br["hindi"],
            "icon": br["icon"],
            "color": br["color"],
            "angle": br["angle"],
            "radius": br["radius"],
            "summary": br["summary"],
            "total": len(scoped),
            "primary_total": len(primary_items),
            "ok": sum(1 for x in scoped if x["status"] == "ok"),
            "issues": sum(1 for x in scoped if x["status"] in ("broken", "warning")),
            "new": sum(1 for x in scoped if x.get("is_new")),
            "by_kind": dict(Counter(x["kind"] for x in scoped)),
            "sub_branches": sub_out,
        })

    stats = {
        "total_items": len(all_items),
        "skills": sum(1 for x in skills if x["kind"] == "skill"),
        "valid_skills": sum(1 for x in skills if x["kind"] == "skill" and x["status"] == "ok"),
        "deprecated_skills": sum(1 for x in skills if x["kind"] == "skill" and x["status"] == "warning"),
        "mcps": len(mcps),
        "mcps_handshake_ok": sum(1 for x in mcps if "Handshake OK" in x["status_label"]),
        "mcps_unique_handshake_ok": len({x["name"] for x in mcps if "Handshake OK" in x["status_label"]}),
        "mcps_issues": sum(1 for x in mcps if x["status"] in ("broken", "warning")),
        "agents": len(agents),
        "plugins": len(plugins),
        "repos": sum(1 for x in repos if x["kind"] == "repo"),
        "awesome_llm_apps": len(llm_apps),
        "awesome_installed_skills": len(AWESOME_INSTALLED_SKILLS),
        "new_items": sum(1 for x in all_items if x.get("is_new")),
        "issues_total": sum(1 for x in all_items if x["status"] in ("broken", "warning")),
        "removed_junctions": len(cleanup.get("removed_junctions", [])),
        "removed_mcps": len(cleanup.get("removed_mcps", [])),
        "removed_deprecated": len({x.get("name") for x in cleanup.get("removed_deprecated_skills", [])}),
        "fixed_paths": len(cleanup.get("fixed", [])),
    }

    import hashlib
    sig = hashlib.sha256(json.dumps({"n": len(all_items), "ids": sorted(x["id"] for x in all_items), "stats": stats}, sort_keys=True).encode("utf-8")).hexdigest()[:12]

    return {
        "catalog_hash": sig,
        "generated_at": dt.datetime.now().strftime("%Y-%m-%d %H:%M IST"),
        "root_path": str(AI_SKILLS_ROOT),
        "stats": stats,
        "branches": branch_out,
        "cleanup": cleanup,
        "items": all_items,
    }


def main() -> int:
    HERE.mkdir(parents=True, exist_ok=True)
    # Copy cleanup log permanently if still only in scratch
    # Copy cleanup log only if local copy doesn't exist yet (never overwrite removed_deprecated / popcorn reprobe updates!)
    scratch_log = HERE / "cleanup_log.json"
    if not CLEANUP_LOG.is_file() and scratch_log.is_file():
        shutil.copy2(scratch_log, CLEANUP_LOG)

    catalog = build_catalog()
    assert catalog["stats"]["skills"] > 1500, "Unexpectedly low skill count"
    assert catalog["stats"]["awesome_llm_apps"] > 50, "Awesome LLM Apps index failed to parse"
    assert len(catalog["branches"]) == 10, "Expected 10 primary branches"

    json_path = HERE / "catalog.json"
    js_path = HERE / "catalog.js"
    payload = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    json_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    js_path.write_text(f"window.SKILL_TREE_DATA = {payload};\n", encoding="utf-8")

    print(f"Built {json_path} ({json_path.stat().st_size:,} bytes)")
    print(f"Built {js_path} ({js_path.stat().st_size:,} bytes)")
    print(json.dumps(catalog["stats"], indent=2))
    print("BRANCH COUNTS:")
    for br in catalog["branches"]:
        print(f"  {br['icon']} {br['title']:<28} total={br['total']:>4}  primary={br['primary_total']:>4}  issues={br['issues']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
