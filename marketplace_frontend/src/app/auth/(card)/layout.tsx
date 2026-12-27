export default function AuthCardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-svh flex-col items-center justify-center bg-background p-4 sm:p-6 md:p-10">
      {children}
    </div>
  );
}
