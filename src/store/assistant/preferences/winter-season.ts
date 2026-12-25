/** 12 月 1 日至次年 1 月 5 日，按用户本地日期判断。 */
export function isWinterSeason(now = new Date()) {
  return now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 5)
}
