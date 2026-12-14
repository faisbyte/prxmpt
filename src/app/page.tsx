import { signIn } from "~/server/auth";

export default function Home() {
  return (
    <main>
      <h1>AI Usage</h1>
      <form
        action={async () => {
          "use server";
          await signIn("github", { redirectTo: "/settings" });
        }}
      >
        <button type="submit">Sign in with GitHub</button>
      </form>
    </main>
  );
}
