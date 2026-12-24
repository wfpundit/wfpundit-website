import { onRequest as handleMovieRequest } from "../../_movie-handler.js";

export async function onRequest(context) {
  return handleMovieRequest({ ...context, params: { path: ["jobs", context.params?.jobId] } });
}
