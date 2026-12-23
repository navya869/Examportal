import serverless from "serverless-http";

let handlerPromise;

export async function handler(event, context) {
  if (!handlerPromise) {
    process.env.NETLIFY = "true";
    handlerPromise = import("../../backend/server.js")
      .then(({ default: app }) => serverless(app))
      .catch((error) => {
        handlerPromise = null;
        throw error;
      });
  }
  return (await handlerPromise)(event, context);
}
