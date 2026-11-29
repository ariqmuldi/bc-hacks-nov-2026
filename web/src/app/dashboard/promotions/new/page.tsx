import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/card";

/** The builder lives on the Promotions page. Old links keep their pre-filled audience and message. */
export default function NewPromotionPage(props: PageProps<"/dashboard/promotions/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Forward searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Forward({ searchParams }: Pick<PageProps<"/dashboard/promotions/new">, "searchParams">): Promise<never> {
  const params = await searchParams;
  const query = new URLSearchParams({ add: "1" });
  for (const key of ["segment", "body"] as const) {
    const value = params[key];
    if (typeof value === "string") query.set(key, value);
  }
  redirect(`/dashboard/promotions?${query.toString()}#add`);
}
