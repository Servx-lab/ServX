import { DatabaseController } from "./DatabaseList";
import { PageLayout } from "@/components/layout/PageLayout";

const Databases = () => (
  <PageLayout
    title="Databases"
    subtitle="Manage and analyze data from multiple connected sources."
    fullWidth={true}
  >
    <div className="flex min-w-0 flex-1 animate-sheet-in flex-col">
      <DatabaseController />
    </div>
  </PageLayout>
);

export default Databases;
