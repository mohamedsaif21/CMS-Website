"use client";

import { useId, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginSchema, type LoginInput } from "@/validations/auth";

const GENERIC_AUTH_ERROR = "Invalid email or password. Please try again.";
const GENERIC_NETWORK_ERROR = "Unable to sign in right now. Please try again.";

export function AdminLoginForm() {
  const emailId = useId();
  const passwordId = useId();
  const emailErrorId = useId();
  const passwordErrorId = useId();
  const authErrorId = useId();

  const isSubmittingRef = useRef(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const isBusy = isSubmitting || isRedirecting;

  const clearAuthError = () => {
    if (authError) {
      setAuthError(null);
    }
  };

  const onSubmit = async (values: LoginInput) => {
    if (isSubmittingRef.current) {
      return;
    }

    isSubmittingRef.current = true;
    setAuthError(null);

    try {
      const result = await signIn("credentials", {
        email: values.email,
        password: values.password,
        redirect: false,
        callbackUrl: "/admin",
      });

      if (!result || result.error || !result.ok) {
        setAuthError(GENERIC_AUTH_ERROR);
        isSubmittingRef.current = false;
        return;
      }

      setIsRedirecting(true);
      setShowPassword(false);
      resetField("password");
      window.location.replace("/admin");
    } catch {
      setAuthError(GENERIC_NETWORK_ERROR);
      isSubmittingRef.current = false;
    }
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmittingRef.current) {
      return;
    }

    isSubmittingRef.current = true;

    void handleSubmit(onSubmit, () => {
      isSubmittingRef.current = false;
    })(event);
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      noValidate
      aria-busy={isBusy}
      aria-describedby={authError ? authErrorId : undefined}
      className="space-y-5"
    >
      {authError ? (
        <div
          id={authErrorId}
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50/85 px-3.5 py-3 text-[0.8125rem] leading-5 text-red-800 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200"
        >
          <AlertCircle
            className="mt-0.5 size-4 shrink-0 text-red-700"
            aria-hidden="true"
          />
          <span>{authError}</span>
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor={emailId} className="text-neutral-800">
          Email address
        </Label>
        <Input
          id={emailId}
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="admin@kavisconstruction.com"
          disabled={isBusy}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? emailErrorId : undefined}
          className="border-neutral-200 bg-white text-neutral-950 placeholder:text-neutral-400 hover:border-neutral-300 focus-visible:border-neutral-900 focus-visible:ring-neutral-900/10 aria-invalid:border-red-600 aria-invalid:ring-red-600/15"
          {...register("email", { onChange: clearAuthError })}
        />
        {errors.email?.message ? (
          <p
            id={emailErrorId}
            role="alert"
            className="text-[0.8125rem] leading-5 text-red-600 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150"
          >
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor={passwordId} className="text-neutral-800">
          Password
        </Label>
        <div className="relative">
          <Input
            id={passwordId}
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            disabled={isBusy}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? passwordErrorId : undefined}
            className="border-neutral-200 bg-white pr-11 text-neutral-950 placeholder:text-neutral-400 hover:border-neutral-300 focus-visible:border-neutral-900 focus-visible:ring-neutral-900/10 aria-invalid:border-red-600 aria-invalid:ring-red-600/15"
            {...register("password", { onChange: clearAuthError })}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isBusy}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            aria-controls={passwordId}
            className="absolute inset-y-0 right-1 my-auto flex size-9 items-center justify-center rounded-md text-neutral-500 transition-colors duration-150 outline-none hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-900/25 disabled:pointer-events-none disabled:opacity-40"
          >
            {showPassword ? (
              <EyeOff className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {errors.password?.message ? (
          <p
            id={passwordErrorId}
            role="alert"
            className="text-[0.8125rem] leading-5 text-red-600 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150"
          >
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={isBusy}
        className="mt-2 h-11 w-full rounded-lg bg-neutral-950 text-sm font-medium text-white transition-all duration-200 hover:bg-neutral-800 focus-visible:border-neutral-950 focus-visible:ring-3 focus-visible:ring-neutral-950/20 disabled:opacity-75"
      >
        {isBusy ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>{isRedirecting ? "Redirecting…" : "Signing in…"}</span>
          </>
        ) : (
          <>
            <span>Sign in</span>
            <ArrowRight
              className="size-4 transition-transform duration-200 group-hover/button:translate-x-0.5"
              aria-hidden="true"
            />
          </>
        )}
      </Button>
    </form>
  );
}
