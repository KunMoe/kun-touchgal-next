// 跳转页倒计时进度条的百分比。delay 是后台设的秒数 (0～60, 不要求整数), timeLeft 每秒减 1:
// 不倒计时 (delay <= 0) 时直接是满的, 不拿 0 当除数; 小数延时的最后一拍 timeLeft 小于 0, 钳在 100
export const getKunCountdownProgress = (delay: number, timeLeft: number) => {
  if (delay <= 0) {
    return 100
  }
  return Math.min(100, Math.max(0, ((delay - timeLeft) / delay) * 100))
}

// 倒计时标签上的秒数。后台的延时不要求整数: 2.2 秒每秒减 1, timeLeft 依次是 2.2、1.2000000000000002、
// 0.20000000000000018、-0.7999999999999998, 原样显示就是这些数。向上取整 (实际等的就是这么多秒),
// 不显示负数
export const getKunCountdownSeconds = (timeLeft: number) =>
  Math.max(0, Math.ceil(timeLeft))
