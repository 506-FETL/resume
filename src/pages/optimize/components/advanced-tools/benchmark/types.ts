export interface WritingTopic {
  title: string
  words: string[]
  question: string
  example: string
}

export interface RoleGuide {
  key: string
  label: string
  aliases: string[]
  topics: WritingTopic[]
}
