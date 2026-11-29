export type SubmitStatusValue = "idle" | "saving" | "success" | "error" | "no-change";

const statusText: Record<Exclude<SubmitStatusValue, "idle">, string> = {
  saving: "Saving...",
  success: "Saved.",
  error: "Could not save.",
  "no-change": "No changes to save.",
};

export function SubmitStatus({ status }: { status: SubmitStatusValue }) {
  if (status === "idle") return null;
  return (
    <p
      role={status === "error" ? "alert" : "status"}
      className={`text-sm ${status === "error" ? "text-red-900" : "text-blue-700"}`}
    >
      {statusText[status]}
    </p>
  );
}
