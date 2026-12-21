import React from "react";
import { Link, useLocation } from "react-router-dom";
import { Hammer } from "lucide-react";
import { PageLayout } from "@/components/layout/PageLayout";
import { EmptySheet } from "@/components/drawing";
import { Button } from "@/components/ui/button";

const TITLES: Record<string, string> = {
  "/scenarios": "Scenario Designer",
  "/reports": "Governance Center",
};

/** Placeholder sheet for console areas that are not built yet (/scenarios, /reports). */
const ComingSoon = () => {
  const { pathname } = useLocation();
  const title = TITLES[pathname.replace(/\/+$/, "")] ?? "This page";

  return (
    <PageLayout title={title} subtitle="Coming soon">
      <EmptySheet
        icon={Hammer}
        title="Not built yet"
        className="mx-auto w-full max-w-xl"
        action={
          <Button asChild variant="outline">
            <Link to="/dashboard">Back to dashboard</Link>
          </Button>
        }
      >
        {title} is not available yet. Nothing here is connected to your data, and there is nothing to set up.
      </EmptySheet>
    </PageLayout>
  );
};

export default ComingSoon;
