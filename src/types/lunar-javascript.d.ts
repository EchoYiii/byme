declare module 'lunar-javascript' {
  export class Lunar {
    static fromDate(date: Date): Lunar;
    static fromYmd(year: number, month: number, day: number): Lunar;

    getLunarYear(): number;
    getLunarMonth(): number;
    getLunarDay(): number;
    getYearInGanZhi(): string;
    getMonthInGanZhi(): string;
    getDayInGanZhi(): string;
    getMonthInChinese(): string;
    getDayInChinese(): string;
    getJieQi(): string | null;
    getFestivals(): string[];
    getDayYi(): string[];
    getDayJi(): string[];
  }

  export class Solar {
    static fromDate(date: Date): Solar;
    static fromYmd(year: number, month: number, day: number): Solar;
  }
}
