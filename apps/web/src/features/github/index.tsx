import GitHubIntegration from "./GitHubIntegration";
import { PageLayout } from "@/components/layout/PageLayout";

const GitHub = () => {
  return (
    <PageLayout
      title="GitHub"
      subtitle="See the activity, deployments and people of your repositories."
      fullWidth
      noPadding
    >
      <GitHubIntegration />
    </PageLayout>
  );
};

export default GitHub;
