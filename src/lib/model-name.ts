/** Model ids like "claude-opus-5-5" or Bedrock ARNs; anything else is dropped. */
export const MODEL_NAME = /^[\w.:/@-]{1,128}$/;
