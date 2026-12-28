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
      className="bg-[#fbfaf6] px-4 py-8 sm:px-8 sm:py-16 lg:px-10 lg:py-20"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <div className="max-w-3xl">
            <h1
              id="blogs-heading"
              className="kavis-font-serif text-[1.85rem] font-medium leading-[1.15] text-[#1e1d1a] sm:text-[clamp(2.125rem,3.6vw,3rem)] sm:leading-[1.14]"
            >
              {heading.heading}
            </h1>
            <p className="mt-3 text-[0.875rem] leading-[1.62] text-[#585249] sm:mt-4 sm:text-[1.0625rem] sm:leading-[1.7]">
              {heading.description}
            </p>
          </div>
        </FadeIn>

        {/* Clean uniform blog cards: image, title, short intro, date, Read More */}
        <div className="mt-7 grid grid-cols-1 gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-7 lg:grid-cols-3">
          {posts.map((post, index) => (
            <FadeIn key={post.id} delayMs={(index % 3) * 50} className="h-full">
              <article className="flex h-full flex-col overflow-hidden rounded-[18px] border border-[#e3dcd0] bg-[#ffffff] p-3 transition-colors duration-200 hover:border-[#c9beac] sm:rounded-[22px] sm:p-3.5">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[13px] bg-[#eae3d7] sm:rounded-[16px]">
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
                  <p className="text-[0.75rem] text-[#686157] sm:text-[0.8125rem]">
                    {post.publishedDate}
                  </p>

                  <h2 className="kavis-font-serif mt-1.5 text-[1.15rem] font-medium leading-[1.3] text-[#1e1d1a] sm:mt-2 sm:text-[1.375rem]">
                    {post.title}
                  </h2>

                  <p className="mt-2 text-[0.84rem] leading-[1.58] text-[#585249] sm:mt-2.5 sm:text-[0.9375rem] sm:leading-[1.64]">
                    {post.excerpt}
                  </p>

                  <div className="mt-auto pt-4 sm:pt-6">
                    <button
                      type="button"
                      onClick={(e) => openPost(post, e.currentTarget)}
                      className="inline-flex min-h-[40px] w-full items-center justify-center rounded-full border border-[#2b2925] bg-transparent px-5 py-2 text-[0.8125rem] font-medium text-[#1e1d1a] transition-colors duration-200 hover:bg-[#1e1d1a] hover:text-[#fbfaf6] sm:min-h-[44px] sm:py-2.5 sm:text-[0.875rem]"
                    >
                      Read More
                    </button>
                  </div>
                </div>
              </article>
            </FadeIn>
          ))}
        </div>

        <p className="mt-10 text-center text-[0.75rem] text-[#686157]">
          {heading.demoNotice}
        </p>
      </div>

      {/* Article Reader Dialog (no category labels) */}
      {activePost && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1b19]/65 p-4 backdrop-blur-[2px] sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePost();
          }}
        >
          <article className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[24px] border border-[#e5dfd4] bg-[#fbfaf6] shadow-xl">
            <div className="relative aspect-[16/9] w-full bg-[#eae3d7]">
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
                className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#fbfaf6]/95 text-[#1e1d1a] transition-colors hover:bg-[#ffffff]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 sm:p-8">
              <p className="text-[0.8125rem] text-[#686157]">
                {activePost.publishedDate}
              </p>

              <h3
                id={titleId}
                className="kavis-font-serif mt-2 text-[1.625rem] font-medium leading-[1.25] text-[#1e1d1a] sm:text-[1.875rem]"
              >
                {activePost.title}
              </h3>

              <div className="mt-5 space-y-4 text-[0.9375rem] leading-[1.72] text-[#585249] sm:text-[1rem]">
                {activePost.bodyParagraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>

              <div className="mt-7 flex justify-end border-t border-[#e5dfd4] pt-5">
                <button
                  type="button"
                  onClick={closePost}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#cfc7ba] px-6 py-2.5 text-[0.8125rem] font-medium text-[#1e1d1a] transition-colors hover:border-[#1e1d1a]"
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
