const AI_PATH = "/api/ai";

export const createAiRoutes = ({ aiController }) => [
  { method: "GET", pathname: "/api/assistant/memory", handler: aiController.getMemory },
  { method: "PATCH", pathname: "/api/assistant/memory", handler: aiController.replaceMemory },
  { method: "DELETE", pathname: "/api/assistant/memory", handler: aiController.forgetMemory },
  {
    method: "GET",
    pathname: `${AI_PATH}/status`,
    handler: aiController.getRuntimeStatus,
  },
  {
    method: "POST",
    pathname: AI_PATH,
    handler: aiController.askQuestion,
  },
  {
    method: "POST",
    pathname: "/api/assistant/message",
    handler: aiController.askQuestion,
  },
  {
    method: "GET",
    pathname: AI_PATH,
    handler: aiController.getConversationHistory,
  },
  {
    method: "DELETE",
    pathname: AI_PATH,
    handler: aiController.clearConversationHistory,
  },
];
