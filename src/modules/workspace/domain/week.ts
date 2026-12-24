export function dashboardDayStarts(now: Date) {
  const monday = new Date(now)

  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))

  return Array.from({ length: 8 }, (_, index) => {
    const day = new Date(monday)

    day.setDate(monday.getDate() + index)

    return day
  })
}

export function localDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}
