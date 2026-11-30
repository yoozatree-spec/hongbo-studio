# 부품 명세

값은 전부 `tokens.json`(= `src/styles/tokens.css`)의 역할 이름으로 쓴다. 구현은 `src/ui/index.tsx`.
참고 대상의 화면은 관찰하지 않았으므로 측정값이 아니라 직접 정한 값이다.

```
Button
  variants  primary, secondary, ghost, danger
  sizes     md 34px, lg 42px, icon 34×34
  states    default, hover, focus-visible(2px accent 링), disabled, pressed(aria-pressed)
  tokens    bg accent / surface, text on-accent / text, radius md, font sm/700
  a11y      실제 <button>. 아이콘만 있는 버튼은 aria-label 과 title 을 같이 둔다
  used on   전부

Field + Input (글, 숫자, 색, 선택 상자, 슬라이더, 토글)
  states    default, focus-visible, invalid(테두리 danger + 아래에 이유), disabled
  tokens    border border-input, radius md, 높이 34px, label xs/700 text-muted
  behaviour 숫자 입력은 치는 동안 고치지 않고, 포커스가 나가거나 Enter 를 누를 때 범위로 맞춘다
  a11y      <label> 로 감싼다. 오류는 role="alert"
  used on   S02–S07

DropZone
  variants  기본, compact
  states    default, drag-over(accent 테두리 + accent-soft), 키보드로 열기(Enter, Space)
  used on   S03, S05, S06

Tabs
  states    selected(accent 밑줄), default
  a11y      role="tablist" / role="tab" + aria-selected
  used on   S03, S06

Dialog
  states    열림, 진행 중(닫기 막음)
  behaviour Esc 와 바깥 클릭으로 닫힘
  a11y      role="dialog", aria-modal, 제목과 연결
  used on   S04

Toast
  variants  info, success, error (오류는 6초, 나머지 3초)
  a11y      aria-live="polite"
  used on   전부

Progress
  a11y      role="progressbar" + aria-valuenow
  used on   S04, S05, S06

File row
  states    대기, 처리 중, 완료, 실패(이유 표시)
  used on   S05, S06

Canvas element (글, 사각형, 원, 선, 사진)
  states    기본, 선택(손잡이), 여러 개 선택, 잠금(손잡이 없음), 숨김, 글 편집 중
  used on   S03
```

## 대비 검사

`npm run contrast` — 15쌍 모두 AA 통과(본문 4.5:1, 입력 테두리 3:1 이상).

## 아직 없는 것

- 어두운 화면 테마
- 부품만 모아 보는 `/design` 화면
