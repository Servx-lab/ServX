import { useSearchParams } from "react-router-dom";
import { DatabaseController } from "./DatabaseList";
import type { DatabaseType } from "./types";
import { PageLayout } from "@/components/layout/PageLayout";

const Databases = () => {
  const [searchParams] = useSearchParams();
  const sourceParam = searchParams.get('source');

  return (
    <PageLayout 
      title="Data Sources" 
      subtitle="Manage and analyze data from multiple connected sources."
      fullWidth={true}
    >
        <div className="flex min-w-0 flex-1 animate-sheet-in flex-col">
            <DatabaseController key={sourceParam} initialSource={sourceParam as DatabaseType} />
        </div>
    </PageLayout>
  );
};

export default Databases;
