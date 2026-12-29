"use client";

import { useCallback, useId, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import { useModalA11y } from "./useModalA11y";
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
  const dialogRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const openPost = (post: BlogPostPreview, trigger: HTMLElement) => {
    lastTriggerRef.current = trigger;
    setActivePost(post);
  };

  const closePost = useCallback(() => {
    setActivePost(null);
  }, []);

  useModalA11y(
    Boolean(activePost),
    dialogRef,
    closeBtnRef,
    lastTriggerRef,
    closePost,
  );

  return (
    <section
      id="blogs"
      aria-labelledby="blogs-heading"
      className="kavis-section bg-[var(--kavis-bg)]"
    >
      <div className="kavis-container">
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
        {posts.length === 0 ? (
          <div className="kavis-heading-gap kavis-card-radius border border-[var(--kavis-border)] bg-[var(--kavis-surface)] p-8 text-center">
            <p className="kavis-body text-[var(--kavis-ink-secondary)]">
              Articles will be available soon.
            </p>
          </div>
        ) : (
          <div className="kavis-heading-gap kavis-grid-gap grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post, index) => (
              <FadeIn key={post.id} delayMs={(index % 3) * 50} className="h-full">
                <article className="kavis-card-radius group flex h-full flex-col overflow-hidden border border-[var(--kavis-border)] bg-[var(--kavis-surface)] p-3 shadow-[0_1px_2px_rgba(32,35,33,0.04)] transition-[border-color,box-shadow] duration-200 hover:border-[var(--kavis-border-strong)] hover:shadow-[0_6px_20px_rgba(32,35,33,0.06)] sm:p-3.5">
                  <div className="kavis-card-radius relative aspect-[16/10] w-full overflow-hidden border border-[var(--kavis-border)]/60 bg-[var(--kavis-bg-muted)]">
                    <Image
                      src={post.image.src}
                      alt={post.image.alt}
                      fill
                      unoptimized
                      priority={index < 3}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      style={
                        post.image.objectPosition
                          ? { objectPosition: post.image.objectPosition }
                          : undefined
                      }
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>

                  <div className="flex flex-1 flex-col px-1 pt-3.5 pb-1 sm:px-1.5 sm:pt-4 sm:pb-1.5">
                    <p className="text-[0.75rem] font-medium tracking-[0.02em] text-[var(--kavis-ink-secondary)] sm:text-[0.8125rem]">
                      {post.publishedDate}
                    </p>

                    <h2 className="kavis-h3-card mt-1.5 text-[var(--kavis-ink)] sm:mt-2">
                      {post.title}
                    </h2>

                    <p className="kavis-desc mt-2 text-[var(--kavis-ink-secondary)] sm:mt-2.5">
                      {post.excerpt}
                    </p>

                    <div className="mt-auto pt-5 sm:pt-6">
                      <button
                        type="button"
                        onClick={(e) => openPost(post, e.currentTarget)}
                        aria-label={`Read more: ${post.title}`}
                        className="kavis-btn kavis-btn-text inline-flex w-full items-center justify-center rounded-full border border-[var(--kavis-border-strong)] bg-transparent px-5 py-2 text-[var(--kavis-ink)] transition-colors duration-200 hover:border-[var(--kavis-navy)] hover:bg-[var(--kavis-navy)] hover:text-[var(--kavis-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] sm:py-2.5"
                      >
                        Read More
                      </button>
                    </div>
                  </div>
                </article>
              </FadeIn>
            ))}
          </div>
        )}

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
          <article
            ref={dialogRef}
            className="kavis-card-radius max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[var(--kavis-border)] bg-[var(--kavis-bg)] shadow-xl"
          >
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
                className="absolute top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--kavis-bg)]/95 text-[var(--kavis-ink)] shadow-sm transition-colors hover:bg-[var(--kavis-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)]"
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
