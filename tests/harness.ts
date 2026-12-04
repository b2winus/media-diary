// 아주 작은 테스트 도구: 이름, 실제 값, 기대 값을 JSON으로 비교한다.
let fails = 0;
let passes = 0;
export function eq(name: string, got: unknown, want: unknown): void {
	const ok = JSON.stringify(got) === JSON.stringify(want);
	if (ok) passes++;
	else {
		fails++;
		console.log(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`);
	}
}
export function done(suite: string): void {
	console.log(`${suite}: ${passes} passed${fails ? `, ${fails} FAILED` : ""}`);
	process.exit(fails ? 1 : 0);
}
