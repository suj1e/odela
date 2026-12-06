export const projectName = (cwd: string): string => {
  const trimmed = cwd.replace(/[\\/]+$/, '')
  return trimmed.split(/[\\/]/).pop() || cwd
}
