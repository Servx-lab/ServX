import GitHubIntegration from "./GitHubIntegration";
import { PageLayout } from "@/components/layout/PageLayout";

const GitHub = () => {
  return (
    <PageLayout
      title="GitHub"
      subtitle="Connect your repositories for automated scanning and insights."
    >
      <GitHubIntegration />
    </PageLayout>
  );
};

export default GitHub;
