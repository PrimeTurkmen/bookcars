import { redirect } from "next/navigation";

// The separate onboarding board repeated the Rent board (same rentals, same stages) and
// still carried the retired Taqeeq buttons. One pipeline: the Rent board shows the stage,
// the rental page's "Next step" guide does the work (owner, 2026-12-01).
export default async function RentalOnboardingPage({ params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  redirect(`/${tenantSlug}/rent`);
}
