import { configureTemplateDefaults } from '@/modules/resume/application/template-defaults'

export function installTemplateDefaults() {
  configureTemplateDefaults({
    async resolveBinding(value) {
      const { resolveDefaultTemplateBinding } =
        await import('@/composition/template/default-selection')

      return resolveDefaultTemplateBinding(value)
    },
    async creationDefaults(selected) {
      const [
        { toTemplateBinding },
        { getDefaultTemplateSelection },
        { resolveTemplate },
        { resumeTemplateSource },
      ] = await Promise.all([
        import('@/modules/template/domain/binding'),
        import('@/composition/template/default-selection'),
        import('@/modules/template/application/runtime/resolve-template'),
        import('@/composition/template/catalog'),
      ])

      const binding =
        selected ??
        toTemplateBinding((await getDefaultTemplateSelection()).template)

      const definition = await resolveTemplate(resumeTemplateSource, binding)

      return { binding, appearance: definition.appearanceDefaults }
    },
  })
}
