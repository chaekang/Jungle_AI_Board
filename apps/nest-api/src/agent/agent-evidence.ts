export function hasObstruction(content: string, tags: string[]): boolean {
  return (
    tags.some((tag) => /시야방해|가림/.test(tag)) ||
    /시야방해|시야 방해|가림|난간|스피커/.test(content)
  );
}
