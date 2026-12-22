// Inkwell is a static site. This worker only serves the uploaded files.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  }
};
