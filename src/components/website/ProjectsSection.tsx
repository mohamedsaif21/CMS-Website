"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { MapPin, X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { ProjectCategory, ProjectItem } from "./types/cms";

interface ProjectsSectionProps {
  heading: {
    eyebrow: string;
    heading: string;
    description: string;
    categories: ProjectCategory[];
  };
  projects: ProjectItem[];
}

/**
 * Horizontal architectural photography gallery inspired by the attached mosaic reference.
 * Large landscape photographs (16:10), exact 5 categories, zero duplicates,
 * minimal titles/locations, and View Details preview dialog.
 */
export function ProjectsSection({ heading, projects }: ProjectsSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<ProjectCategory>("All");
  const [activeProject, setActiveProject] = useState<ProjectItem | null>(null);
  const dialogTitleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  const filteredProjects = useMemo(() => {
    if (selectedCategory === "All") return projects;
    return projects.filter((project) => project.category === selectedCategory);
  }, [projects, selectedCategory]);

  const openProject = (project: ProjectItem, trigger: HTMLElement) => {
    lastFocusedRef.current = trigger;
    setActiveProject(project);
  };

  const closeProject = () => {
    setActiveProject(null);
    window.requestAnimationFrame(() => {
      lastFocusedRef.current?.focus();
    });
  };

  useEffect(() => {
    if (!activeProject) return;

    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveProject(null);
        window.requestAnimationFrame(() => {
          lastFocusedRef.current?.focus();
        });
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [activeProject]);

  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="bg-[var(--kavis-bg)] px-5 py-14 sm:px-8 sm:py-16 lg:px-10 lg:py-20"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="kavis-eyebrow mb-3">{heading.eyebrow}</p>
              <h1
                id="projects-heading"
                className="kavis-font-serif text-[clamp(2.125rem,3.6vw,3rem)] font-medium leading-[1.14] text-[var(--kavis-ink)]"
              >
                {heading.heading}
              </h1>
            </div>
            <p className="max-w-md text-[0.9375rem] leading-[1.68] text-[var(--kavis-ink-secondary)] sm:text-[1rem]">
              {heading.description}
            </p>
          </div>
        </FadeIn>

        {/* Category Filter Buttons */}
        <div className="mt-10 flex flex-wrap gap-2 border-b border-[var(--kavis-border)] pb-6">
          <div
            role="group"
            aria-label="Filter projects by category"
            className="flex flex-wrap gap-2"
          >
            {heading.categories.map((category) => {
              const isSelected = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedCategory(category)}
                  className={`min-h-[40px] rounded-full border px-4 py-2 text-[0.8125rem] font-medium transition-colors duration-200 ${
                    isSelected
                      ? "border-[var(--kavis-navy)] bg-[var(--kavis-navy)] text-[var(--kavis-surface)]"
                      : "border-[var(--kavis-border)] bg-[var(--kavis-surface)] text-[var(--kavis-ink-secondary)] hover:border-[var(--kavis-navy)] hover:text-[var(--kavis-ink)]"
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        {/* Horizontal Architectural Landscape Gallery Grid */}
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:gap-7">
          {filteredProjects.map((project, index) => {
            const isWideLead =
              selectedCategory === "All" && index === 0;

            return (
              <FadeIn
                key={project.id}
                delayMs={(index % 2) * 55}
                className={isWideLead ? "md:col-span-2" : ""}
              >
                <article className="flex h-full flex-col overflow-hidden rounded-[22px] border border-[var(--kavis-border)] bg-[var(--kavis-surface)] p-3.5 transition-colors duration-200 hover:border-[var(--kavis-border-strong)]">
                  <div
                    className={`relative w-full overflow-hidden rounded-[16px] bg-[var(--kavis-bg-muted)] ${
                      isWideLead
                        ? "aspect-[16/9] md:aspect-[21/9]"
                        : "aspect-[16/10]"
                    }`}
                  >
                    <Image
                      src={project.image.src}
                      alt={project.image.alt}
                      fill
                      priority={index < 2}
                      sizes={
                        isWideLead
                          ? "(max-width: 1280px) 100vw, 1240px"
                          : "(max-width: 768px) 100vw, 50vw"
                      }
                      className="object-cover"
                    />
                    <span className="absolute top-3.5 left-3.5 inline-flex items-center rounded-full border border-white/20 bg-[var(--kavis-scrim)]/75 px-3 py-1 text-[0.75rem] font-medium leading-none text-[var(--kavis-surface)]">
                      {project.category}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-3 px-2 pt-4 pb-1 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h2 className="kavis-font-serif text-[1.375rem] font-medium leading-[1.25] text-[var(--kavis-ink)]">
                        {project.title}
                      </h2>
                      <p className="mt-1 flex items-center gap-1.5 text-[0.8125rem] text-[var(--kavis-ink-secondary)]">
                        <MapPin
                          className="h-3.5 w-3.5 shrink-0 text-[var(--kavis-navy)]"
                          aria-hidden="true"
                        />
                        <span>{project.location}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => openProject(project, e.currentTarget)}
                      className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-full border border-[var(--kavis-border-strong)] bg-transparent px-6 py-2 text-[0.8125rem] font-medium text-[var(--kavis-ink)] transition-colors duration-200 hover:border-[var(--kavis-navy)] hover:bg-[var(--kavis-navy)] hover:text-[var(--kavis-surface)]"
                    >
                      View Details
                    </button>
                  </div>
                </article>
              </FadeIn>
            );
          })}
        </div>
      </div>

      {/* Accessible Project Details Modal */}
      {activeProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={dialogTitleId}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--kavis-scrim)]/65 p-4 backdrop-blur-[2px] sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeProject();
          }}
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[24px] border border-[var(--kavis-border)] bg-[var(--kavis-bg)] shadow-xl">
            <div className="relative aspect-[16/9] w-full bg-[var(--kavis-bg-muted)]">
              <Image
                src={activeProject.image.src}
                alt={activeProject.image.alt}
                fill
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover"
              />
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeProject}
                aria-label="Close project details"
                className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--kavis-bg)]/95 text-[var(--kavis-ink)] transition-colors hover:bg-[var(--kavis-surface)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 sm:p-8">
              <p className="kavis-eyebrow">{activeProject.category}</p>
              <h3
                id={dialogTitleId}
                className="kavis-font-serif mt-2 text-[1.75rem] font-medium leading-[1.2] text-[var(--kavis-ink)]"
              >
                {activeProject.title}
              </h3>

              <p className="mt-2 flex items-center gap-1.5 text-[0.875rem] text-[var(--kavis-ink-secondary)]">
                <MapPin className="h-4 w-4 text-[var(--kavis-navy)]" aria-hidden="true" />
                <span>{activeProject.location}</span>
              </p>

              <p className="mt-4 text-[0.9375rem] leading-[1.7] text-[var(--kavis-ink-secondary)] sm:text-[1rem]">
                {activeProject.description}
              </p>

              <div className="mt-6">
                <h4 className="font-sans text-[0.75rem] font-medium tracking-[0.12em] text-[var(--kavis-ink)] uppercase">
                  Key Highlights
                </h4>
                <ul className="mt-3 space-y-2">
                  {activeProject.highlights.map((highlight) => (
                    <li
                      key={highlight}
                      className="flex items-start gap-2 text-[0.9375rem] text-[var(--kavis-ink-secondary)]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--kavis-navy)]"
                      />
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 flex flex-col gap-3 border-t border-[var(--kavis-border)] pt-6 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeProject}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--kavis-border-strong)] px-6 py-2.5 text-[0.8125rem] font-medium text-[var(--kavis-ink)] transition-colors hover:border-[var(--kavis-ink)]"
                >
                  Close
                </button>
                <Link
                  href={`/booking?service=${encodeURIComponent(activeProject.category)}`}
                  onClick={() => setActiveProject(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--kavis-navy)] px-6 py-2.5 text-[0.8125rem] font-medium text-[var(--kavis-surface)] transition-colors hover:bg-[var(--kavis-navy-hover)]"
                >
                  Book a Consultation
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
