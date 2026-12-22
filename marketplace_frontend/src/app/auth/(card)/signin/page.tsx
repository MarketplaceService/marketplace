import { SignInForm } from "@/components/auth/signin-form";
import { Suspense } from "react";

const SignInPage = () => {
  return (
    <div className="w-full max-w-sm md:max-w-4xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-b from-primary/20 via-background to-primary/20"
      />
      <Suspense>
        <SignInForm />
      </Suspense>
    </div>
  );
};

export default SignInPage;
