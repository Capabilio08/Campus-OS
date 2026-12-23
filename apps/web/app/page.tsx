import { redirect } from "next/navigation";

/** Campus OS has no marketing page of its own: people sign in. */
export default function Home() {
  redirect("/login");
}
