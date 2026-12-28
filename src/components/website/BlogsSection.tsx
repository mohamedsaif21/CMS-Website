"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { BlogPostPreview } from "./types/cms";

interface BlogsSectionProps {
  heading: {
    heading: string;
    description: string;
    demoNotice: string;
  };
  posts: BlogPostPreview[];
}

export function BlogsSection({ heading, posts }: BlogsSectionProps) {
  const [activePost, setActivePost] = useState<BlogPostPreview | null>(null);
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const openPost = (post: BlogPostPreview, trigger: HTMLElement) => {
    lastTriggerRef.current = trigger;
    setActivePost(post);
  };

  const closePost = () => {
    setActivePost(null);
    window.requestAnimationFrame(() => lastTriggerRef.current?.focus());
  };

  useEffect(() => {
    if (!activePost) return;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActivePost(null);
        window.requestAnimationFrame(() => lastTriggerRef.current?.focus());
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activePost]);

  return (
    <section
      id="blogs"
      aria-labelledby="blogs-heading"
      className="bg-[var(--kavis-bg)] px-4 py-8 sm:px-8 sm:py-16 lg:px-10 lg:py-20"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <div className="max-w-3xl">
            <h1
              id="blogs-heading"
              className="kavis-h2-section text-[var(--kavis-ink)]"
            >
              {heading.heading}
            </h1>
            <p className="kavis-body mt-3 text-[var(--kavis-ink-secondary)] sm:mt-4">
              {heading.description}
            </p>
          </div>
        </FadeIn>

        {/* Clean uniform blog cards: image, title, short intro, date, Read More */}
        <div className="mt-7 grid grid-cols-1 gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-7 lg:grid-cols-3">
          {posts.map((post, index) => (
            <FadeIn key={post.id} delayMs={(index % 3) * 50} className="h-full">
              <article className="flex h-full flex-col overflow-hidden rounded-[18px] border border-[var(--kavis-border)] bg-[var(--kavis-surface)] p-3 transition-colors duration-200 hover:border-[var(--kavis-border-strong)] sm:rounded-[22px] sm:p-3.5">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[13px] bg-[var(--kavis-bg-muted)] sm:rounded-[16px]">
                  <Image
                    src={post.image.src}
                    alt={post.image.alt}
                    fill
                    unoptimized
                    priority={index < 3}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover"
                  />
                </div>

                <div className="flex flex-1 flex-col px-1 pt-3 pb-1 sm:px-1.5 sm:pt-4 sm:pb-1.5">
                  <p className="text-[0.75rem] text-[var(--kavis-ink-secondary)] sm:text-[0.8125rem]">
                    {post.publishedDate}
                  </p>

                  <h2 className="kavis-h3-card mt-1.5 text-[var(--kavis-ink)] sm:mt-2">
                    {post.title}
                  </h2>

                  <p className="kavis-desc mt-2 text-[var(--kavis-ink-secondary)] sm:mt-2.5">
                    {post.excerpt}
                  </p>

                  <div className="mt-auto pt-4 sm:pt-6">
                    <button
                      type="button"
                      onClick={(e) => openPost(post, e.currentTarget)}
                      className="kavis-btn-text inline-flex min-h-[40px] w-full items-center justify-center rounded-full border border-[var(--kavis-border-strong)] bg-transparent px-5 py-2 text-[var(--kavis-ink)] transition-colors duration-200 hover:border-[var(--kavis-navy)] hover:bg-[var(--kavis-navy)] hover:text-[var(--kavis-surface)] sm:min-h-[44px] sm:py-2.5"
                    >
                      Read More
                    </button>
                  </div>
                </div>
              </article>
            </FadeIn>
          ))}
        </div>

        <p className="mt-10 text-center text-[0.75rem] text-[var(--kavis-ink-secondary)]">
          {heading.demoNotice}
        </p>
      </div>

      {/* Article Reader Dialog (no category labels) */}
      {activePost && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--kavis-scrim)]/65 p-4 backdrop-blur-[2px] sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePost();
          }}
        >
          <article className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[24px] border border-[var(--kavis-border)] bg-[var(--kavis-bg)] shadow-xl">
            <div className="relative aspect-[16/9] w-full bg-[var(--kavis-bg-muted)]">
              <Image
                src={activePost.image.src}
                alt={activePost.image.alt}
                fill
                unoptimized
                sizes="(max-width: 768px) 100vw, 672px"
                className="object-cover"
              />
              <button
                ref={closeBtnRef}
                type="button"
                onClick={closePost}
                aria-label="Close article preview"
                className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--kavis-bg)]/95 text-[var(--kavis-ink)] transition-colors hover:bg-[var(--kavis-surface)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 sm:p-8">
              <p className="text-[0.8125rem] text-[var(--kavis-ink-secondary)]">
                {activePost.publishedDate}
              </p>

              <h3
                id={titleId}
                className="kavis-h2-section mt-2 text-[var(--kavis-ink)]"
              >
                {activePost.title}
              </h3>

              <div className="kavis-body mt-5 space-y-4 text-[var(--kavis-ink-secondary)]">
                {activePost.bodyParagraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>

              <div className="mt-7 flex justify-end border-t border-[var(--kavis-border)] pt-5">
                <button
                  type="button"
                  onClick={closePost}
                  className="kavis-btn-text inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--kavis-border-strong)] px-6 py-2.5 text-[var(--kavis-ink)] transition-colors hover:border-[var(--kavis-ink)]"
                >
                  Close
                </button>
              </div>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
