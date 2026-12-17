import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

import { Questionnaire } from "@/components/questionnaire/Questionnaire";
import { Button } from "@/components/ui/button";
import { formDefinitionQuery } from "@/lib/queries";

const TITLE = "Grenergy Battery Requirements Questionnaire";
const DESCRIPTION =
  "Share your LiFePO4 battery project details — voltage, capacity, features, quantities and shipping needs — and let the Grenergy team recommend a solution.";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(formDefinitionQuery),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
  errorComponent: FormError,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center p-6 text-muted-foreground">
      The questionnaire could not be found.
    </div>
  ),
});

function FormError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">The questionnaire did not load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Please try again in a moment.</p>
        <Button
          className="mt-6"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          Try again
        </Button>
      </div>
    </div>
  );
}

function Index() {
  const { data: sections } = useSuspenseQuery(formDefinitionQuery);
  if (sections.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6 text-center text-muted-foreground">
        The questionnaire is being updated. Please check back shortly.
      </div>
    );
  }
  return <Questionnaire sections={sections} />;
}
