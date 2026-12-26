import { toast as show } from "sonner";

interface Message {
  title: string;
  description?: string;
  variant?: "default" | "destructive";
}

const toast = ({ title, description, variant }: Message) =>
  (variant === "destructive" ? show.error : show)(title, {
    description,
    // Long enough to read the text under the title
    duration: description ? 7000 : 4000,
  });

/** Shown by the app's one Toaster, so messages stack up instead of covering each other. */
export const useToast = () => ({ toast });
