import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Compass, Layers } from 'lucide-react';
import heroVillaImg from '../assets/images/hero_courtyard_villa_1798204201908.jpg';
import interiorLivingImg from '../assets/images/showcase_interior_living_1798204204305.jpg';
import cutawayStudyImg from '../assets/images/showcase_cutaway_study_1798204204681.jpg';
import towerFacadeImg from '../assets/images/showcase_tower_facade_1798204205153.jpg';
import blenderDetailImg from '../assets/images/showcase_blender_render_1798204203240.jpg';

export type StudioLaunchIntent =
  | 'studio'
  | 'ai-chat'
  | 'generate'
  | 'import'
  | 'site-map'
  | 'export'
  | 'empire-tower';

interface HomePageProps {
  onEnterStudio: (intent: StudioLaunchIntent) => void;
  savedCount: number;
}

function ArchitecturalImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1d222b] via-[#141820] to-[#0f1217] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Layers className="mb-2 h-6 w-6 text-[#d9a460]/70" />
        <p className="font-display text-sm font-medium text-[#d4cfc6]">
          {fallbackTitle}
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const BUILD_STAGES = [
  {
    num: '01.',
    title: 'Plan Analysis',
    desc: 'Reads room schedules, drawing scale, envelope dimensions, and solar orientation before placing geometry.',
  },
  {
    num: '02.',
    title: 'Structure & Slabs',
    desc: 'Anchors foundation slabs, perimeter columns, upper floor decks, and the exact stair void cutout.',
  },
  {
    num: '03.',
    title: 'Exterior & Openings',
    desc: 'Splits exterior walls at interior joins with frosted bathroom glass, kitchen ribbons, and terrace sliders.',
  },
  {
    num: '04.',
    title: 'Interior & Stairs',
    desc: 'Builds stair-safe trimmed partitions, corner-offset framed doors, and open-riser timber staircases.',
  },
  {
    num: '05.',
    title: 'Furnish & Landscape',
    desc: 'Places room-scaled furnishings, architectural pendants, exterior decks, water planes, and branching trees.',
  },
  {
    num: '06.',
    title: '3D Audit & Repair',
    desc: 'Checks constructed meshes for overlaps, clearances, and grounding with one-click camera jumps to each note.',
  },
];

const FEATURED_PROJECTS: Array<{
  id: string;
  title: string;
  meta: string;
  description: string;
  cta: string;
  intent: StudioLaunchIntent;
  image: string;
}> = [
  {
    id: 'crestview',
    title: 'Crestview 10F Tower',
    meta: '10 Floors · 2 × 3 BHK / Floor · White Minimalist',
    description:
      'Explore the default 10-story minimalist tower with dark aluminum frames, Ground Floor Lobby, Gym, and Lounge, plus mirrored zero-overlap 3 BHK flats on every floor.',
    cta: 'Open 10F Tower',
    intent: 'studio',
    image: towerFacadeImg,
  },
  {
    id: 'empire',
    title: 'Empire 14F Residence',
    meta: '14 Floors · Structural Grid Tower',
    description:
      'Switch levels interactively from F1 to F14, inspect individual 2BHK and 3BHK floor plates, and orbit the landscaped podium facade.',
    cta: 'Explore 14F Tower',
    intent: 'empire-tower',
    image: interiorLivingImg,
  },
  {
    id: 'cutaway',
    title: 'Custom Plan Import',
    meta: 'DXF · SVG · PDF · Image Upload',
    description:
      'Upload architectural drawings or sketches, review detected openings and scale notes, and step through the 6-stage spatial build rail.',
    cta: 'Import Floor Plan',
    intent: 'import',
    image: cutawayStudyImg,
  },
];

export function HomePage({ onEnterStudio, savedCount }: HomePageProps) {
  return (
    <div className="h-[100dvh] w-screen overflow-y-auto overflow-x-hidden bg-[#0f1217] text-[#f3f1ed]">
      {/* Top Bar Contract: exactly 3 zones (Wordmark — 4 single-line links — 1 primary CTA) */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0f1217]/97">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-6 lg:px-10">
          <a
            href="#top"
            className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Atelier Plan
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#b9b4aa]"
          >
            <a
              href="#capabilities"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              Capabilities
            </a>
            <a
              href="#projects"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              Projects
            </a>
            <a
              href="#workflow"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              Workflow
            </a>
            <a
              href="#export"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-white"
            >
              Export
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onEnterStudio('studio')}
            className="rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] whitespace-nowrap shrink-0 transition-colors hover:bg-[#ebb875] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9a460]"
          >
            Open 3D Studio
          </button>
        </div>
      </header>

      {/* Hero Section: Full-bleed architectural focal anchor */}
      <section id="top" className="relative flex min-h-[76vh] w-full items-end overflow-hidden">
        <ArchitecturalImage
          src={heroVillaImg}
          alt="Modern two-story limestone and cedar courtyard pavilion reflected in a calm pool at golden hour"
          fallbackTitle="Crestview 10F — 10-Story Dual 3 BHK Architecture"
          priority
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0f1217] via-[#0f1217]/52 to-[#0f1217]/28"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0f1217]/78 via-[#0f1217]/24 to-transparent"
        />

        <div className="relative z-10 mx-auto w-full max-w-[1280px] px-6 pt-28 pb-14 lg:px-10 lg:pb-16">
          <div className="max-w-2xl">
            <h1
              className="font-display font-semibold tracking-tight text-white"
              style={{
                fontSize: 'clamp(2.35rem, 4.5vw, 4rem)',
                lineHeight: 1.06,
                textWrap: 'balance',
              }}
            >
              Floor plans built into living 3D architecture.
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#e2ddd4] sm:text-base">
              Import CAD drawings, PDFs, or sketches, refine layouts conversationally with Atelier AI, and walk every room, stair, opening, and material inside a real-time 3D viewport.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => onEnterStudio('studio')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#d9a460] px-6 py-2.5 text-sm font-semibold text-[#14171c] whitespace-nowrap shrink-0 transition-colors hover:bg-[#ebb875] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9a460]"
              >
                <span>Open 3D Studio</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onEnterStudio('ai-chat')}
                className="inline-flex min-h-[44px] items-center gap-1.5 border-b border-white/40 pb-0.5 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:border-[#d9a460] hover:text-[#f7d9ab]"
              >
                <Compass className="h-4 w-4 text-[#d9a460]" />
                <span>Ask Atelier AI</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Unboxed Architectural Specifications Strip */}
      <section aria-label="Platform specifications" className="border-y border-white/10 bg-[#12161c]">
        <div className="mx-auto grid max-w-[1280px] grid-cols-2 divide-y divide-white/8 px-6 sm:grid-cols-4 sm:divide-y-0 sm:divide-x lg:px-10">
          <div className="py-6 sm:pr-6">
            <p className="font-mono-num text-2xl font-medium text-white">6 Stages</p>
            <p className="mt-1 text-xs text-[#9e9990]">From plan analysis to 3D audit</p>
          </div>
          <div className="py-6 sm:px-6">
            <p className="font-mono-num text-2xl font-medium text-white">DXF · SVG · PDF</p>
            <p className="mt-1 text-xs text-[#9e9990]">Direct plan &amp; image import</p>
          </div>
          <div className="py-6 sm:px-6">
            <p className="font-mono-num text-2xl font-medium text-white">14 Modules</p>
            <p className="mt-1 text-xs text-[#9e9990]">Modular Blender 4.x Python export</p>
          </div>
          <div className="py-6 sm:pl-6">
            <p className="font-mono-num text-2xl font-medium text-white">
              {savedCount > 0 ? `${savedCount} Saved` : '1–16 Floors'}
            </p>
            <p className="mt-1 text-xs text-[#9e9990]">
              {savedCount > 0 ? 'Custom plans ready in studio' : 'Villas and residential towers'}
            </p>
          </div>
        </div>
      </section>

      {/* Capabilities: Asymmetric editorial rhythm paired with real photography */}
      <section id="capabilities" className="mx-auto max-w-[1280px] px-6 py-20 lg:px-10 lg:py-24">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 md:flex-row md:items-end">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-[#d9a460]">Capabilities</p>
            <h2
              className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-white lg:text-[2.25rem]"
              style={{ textWrap: 'balance' }}
            >
              One unified pipeline from sketch to presentation.
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-[#a8a49c]">
            Every wall segment, doorway, stair run, and material finish stays synchronized between the live WebGL viewer and your Blender export bundle.
          </p>
        </div>

        {/* Row 1: Atelier AI Conversational Workspace */}
        <div className="mt-14 grid items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-5">
            <p className="font-mono-num text-xs text-[#d9a460]">01.</p>
            <h3 className="mt-2 font-display text-2xl font-semibold text-white">
              Conversational Architect Agent
            </h3>
            <p className="mt-3 text-[15px] leading-relaxed text-[#b9b4aa]">
              Work side by side with Atelier AI inside the 3D studio. Ask it to audit stair clearances, add a study, widen the living zone, adjust materials, attach a live viewport screenshot for critique, or design a new residence from scratch.
            </p>
            <div className="mt-6 flex items-center gap-6">
              <button
                type="button"
                onClick={() => onEnterStudio('ai-chat')}
                className="inline-flex items-center gap-1.5 border-b border-[#d9a460]/70 pb-0.5 text-sm font-medium text-[#f7d9ab] transition-colors hover:border-[#d9a460] hover:text-white"
              >
                <span>Open Atelier AI</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onEnterStudio('generate')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#b9b4aa] transition-colors hover:text-white"
              >
                <span>Generate New Plan</span>
              </button>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-white/10 bg-[#14181f] lg:col-span-7">
            <ArchitecturalImage
              src={interiorLivingImg}
              alt="Sunlit double-height interior living room with floating oak and glass staircase opening to a garden"
              fallbackTitle="Double-Height Interior & Staircase"
              className="aspect-[4/3] h-full w-full object-cover"
            />
          </div>
        </div>

        {/* Row 2: Spatial Solver & Cutaway Verification */}
        <div className="mt-20 grid items-stretch gap-10 lg:grid-cols-12">
          <div className="order-2 overflow-hidden rounded-xl border border-white/10 bg-[#14181f] lg:order-1 lg:col-span-7">
            <ArchitecturalImage
              src={cutawayStudyImg}
              alt="Isometric architectural cutaway showing furnished living, kitchen, bedrooms, bathrooms, and staircase"
              fallbackTitle="Isometric Cutaway Model"
              className="aspect-[4/3] h-full w-full object-cover"
            />
          </div>
          <div className="order-1 flex flex-col justify-center lg:order-2 lg:col-span-5">
            <p className="font-mono-num text-xs text-[#d9a460]">02.</p>
            <h3 className="mt-2 font-display text-2xl font-semibold text-white">
              Room-Matched Openings &amp; Collision Checks
            </h3>
            <p className="mt-3 text-[15px] leading-relaxed text-[#b9b4aa]">
              Exterior walls split cleanly at every interior partition join so windows never intersect interior walls. Bathrooms receive frosted privacy glazing, kitchens receive counter-height ribbon windows, CAD walls gain framed doorways, and post-build checks verify clearances.
            </p>
            <div className="mt-6 flex items-center gap-6">
              <button
                type="button"
                onClick={() => onEnterStudio('import')}
                className="inline-flex items-center gap-1.5 border-b border-[#d9a460]/70 pb-0.5 text-sm font-medium text-[#f7d9ab] transition-colors hover:border-[#d9a460] hover:text-white"
              >
                <span>Import CAD or Image</span>
                <ArrowUpRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onEnterStudio('site-map')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#b9b4aa] transition-colors hover:text-white"
              >
                <span>Pick Site Coordinates</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Projects / Live Entry Cards */}
      <section id="projects" className="border-t border-white/10 bg-[#12161c] py-20 lg:py-24">
        <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-[#d9a460]">Live Studio Projects</p>
            <h2
              className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-white lg:text-[2.25rem]"
              style={{ textWrap: 'balance' }}
            >
              Start inside a built project or upload your own.
            </h2>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {FEATURED_PROJECTS.map((project) => (
              <article key={project.id} className="group flex flex-col">
                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#171b22]">
                  <ArchitecturalImage
                    src={project.image}
                    alt={project.title}
                    fallbackTitle={project.title}
                    className="aspect-[4/3] w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <p className="mt-4 font-mono-num text-[11px] text-[#9e9990]">
                  {project.meta}
                </p>
                <h3 className="mt-1 font-display text-lg font-semibold text-white">
                  {project.title}
                </h3>
                <p className="mt-1.5 flex-1 text-sm leading-relaxed text-[#a8a49c]">
                  {project.description}
                </p>
                <button
                  type="button"
                  onClick={() => onEnterStudio(project.intent)}
                  className="mt-4 inline-flex w-fit items-center gap-1.5 border-b border-white/25 pb-0.5 text-xs font-semibold text-white transition-colors hover:border-[#d9a460] hover:text-[#f7d9ab]"
                >
                  <span>{project.cta}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Six-Stage Workflow Ledger */}
      <section id="workflow" className="mx-auto max-w-[1280px] px-6 py-20 lg:px-10 lg:py-24">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-[#d9a460]">Step-by-Step Build Rail</p>
            <h2
              className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-white lg:text-[2.25rem]"
              style={{ textWrap: 'balance' }}
            >
              Inspect every layer as the building goes up.
            </h2>
          </div>
          <p className="max-w-sm text-sm text-[#a8a49c]">
            Pause, step forward or back, edit envelope dimensions on the fly, and verify each stage visually inside the viewport.
          </p>
        </div>

        <div className="mt-12 grid gap-x-10 gap-y-0 border-t border-white/10 md:grid-cols-2 lg:grid-cols-3">
          {BUILD_STAGES.map((s) => (
            <div
              key={s.num}
              className="flex flex-col border-b border-white/10 py-6"
            >
              <span className="font-mono-num text-xs text-[#d9a460]">{s.num}</span>
              <h3 className="mt-1.5 font-display text-base font-semibold text-white">
                {s.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#a8a49c]">
                {s.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Export & Material Fidelity Showcase */}
      <section id="export" className="border-t border-white/10 bg-[#12161c] py-20 lg:py-24">
        <div className="mx-auto max-w-[1280px] px-6 lg:px-10">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0f1217]">
            <div className="relative aspect-[16/9] max-h-[460px] w-full overflow-hidden">
              <ArchitecturalImage
                src={blenderDetailImg}
                alt="Close-up facade corner showing honed limestone, western red cedar soffit, bronze mullions, and glass reflections"
                fallbackTitle="Blender 4.x PBR Material Pipeline"
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0f1217] via-[#0f1217]/35 to-transparent"
              />
            </div>
            <div className="flex flex-col justify-between gap-6 p-7 sm:p-10 lg:flex-row lg:items-end">
              <div className="max-w-xl">
                <p className="text-xs font-medium text-[#d9a460]">Production Handoff</p>
                <h2
                  className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl"
                  style={{ textWrap: 'balance' }}
                >
                  Export directly to Blender 4.x Cycles, GLB, GLTF, or OBJ.
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#a8a49c]">
                  Download the full modular Python scene package with matching canonical walls, room-matched openings, physically based material setups, lighting rigs, and local Cycles render commands.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => onEnterStudio('export')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#d9a460] px-5 py-2.5 text-sm font-semibold text-[#14171c] whitespace-nowrap shrink-0 transition-colors hover:bg-[#ebb875]"
                >
                  <span>Open Studio Export</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onEnterStudio('studio')}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-white/18 px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:border-[#d9a460] hover:text-[#f7d9ab]"
                >
                  Launch Viewer
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/10 bg-[#0f1217] py-10">
        <div className="mx-auto flex max-w-[1280px] flex-col justify-between gap-6 px-6 sm:flex-row sm:items-center lg:px-10">
          <div>
            <p className="font-display text-base font-semibold text-white">Atelier Plan</p>
            <p className="mt-0.5 text-xs text-[#8d8a82]">
              Interactive 3D architectural visualization and spatial design studio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#a8a49c]">
            <button
              type="button"
              onClick={() => onEnterStudio('generate')}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              AI Generate
            </button>
            <button
              type="button"
              onClick={() => onEnterStudio('import')}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              Import CAD
            </button>
            <button
              type="button"
              onClick={() => onEnterStudio('site-map')}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              Site Map
            </button>
            <button
              type="button"
              onClick={() => onEnterStudio('ai-chat')}
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              Atelier AI
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
