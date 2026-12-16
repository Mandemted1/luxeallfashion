import { redirect } from "next/navigation";

// The bag is a panel now (components/mini-bag.tsx); old links open it.
export default function BagPage() {
  redirect("/?bag=open");
}
