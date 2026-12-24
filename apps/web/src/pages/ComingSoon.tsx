import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Hammer } from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { EmptyState } from "@/components/kit";
import { Button } from "@/components/ui/button";

const TITLES: Record<string, string> = {
  "/scenarios": "Scenario Designer",
  "/reports": "Governance Center",
};

/** Placeholder page for console areas that are not built yet (/scenarios, /reports). */
const ComingSoon = () => {
  const { pathname } = useLocation();
  const title = TITLES[pathname.replace(/\/+$/, "")] ?? "This page";

  return (
    <PageLayout title={title} subtitle="Coming soon">
      <EmptyState
        icon={Hammer}
        title="Not built yet"
        className="rounded-3xl py-20"
        action={
          <Button asChild variant="outline">
            <Link to="/dashboard">Back to dashboard</Link>
          </Button>
        }
      >
        {title} is not available yet. Nothing here is connected to your data, and there is nothing to set up.
      </EmptyState>
    </PageLayout>
  );
};

export default ComingSoon;
