"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Heart, Plus } from "lucide-react";
import { toggleFollowAction, toggleLikeAction } from "@/app/college/[slug]/actions";

/** Follow the college's page. Shows the new state at once and puts it back if the server says no. */
export function FollowButton({ slug, following, signedIn }: { slug: string; following: boolean; signedIn: boolean }) {
  const [on, setOn] = useState(following);
  const [pending, start] = useTransition();
  const router = useRouter();
  function click() {
    if (!signedIn) return router.push("/login");
    const was = on;
    setOn(!was);
    start(async () => {
      const r = await toggleFollowAction(slug);
      if (!r.ok) setOn(was);
      else router.refresh();
    });
  }
  return (
    <button type="button" onClick={click} disabled={pending} className={`pp-btn ${on ? "on" : "primary"}`} aria-pressed={on}>
      {on ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
      {on ? "Following" : signedIn ? "Follow" : "Sign in to follow"}
    </button>
  );
}

export function LikeButton({ slug, postId, likes, liked, signedIn }: { slug: string; postId: string; likes: number; liked: boolean; signedIn: boolean }) {
  const [state, setState] = useState({ on: liked, n: likes });
  const [, start] = useTransition();
  const router = useRouter();
  function click() {
    if (!signedIn) return router.push("/login");
    const prev = state;
    setState({ on: !prev.on, n: prev.n + (prev.on ? -1 : 1) });
    start(async () => {
      const r = await toggleLikeAction(slug, postId);
      if (r.ok) setState({ on: r.on, n: r.count });
      else setState(prev);
    });
  }
  return (
    <button type="button" onClick={click} className={`pp-act${state.on ? " liked" : ""}`} aria-pressed={state.on} aria-label={state.on ? "Unlike" : "Like"}>
      <Heart size={18} aria-hidden /> {state.n > 0 ? state.n : "Like"}
    </button>
  );
}
