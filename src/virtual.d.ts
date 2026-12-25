declare module 'virtual:course-meta' {
  const meta: { modules: import('./content/meta').ModuleMeta[]; problems: import('./content/meta').ProblemMeta[] }
  export default meta
}
