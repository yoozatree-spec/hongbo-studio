# 홍보공방 (가칭)

가게 사장님과 1인 판매자를 위한 홍보물 제작 도구입니다. 브라우저 안에서만 동작하고,
서버·로그인·외부 AI를 쓰지 않습니다. 사진과 문서는 컴퓨터 밖으로 나가지 않습니다.

## 들어 있는 도구

| 도구 | 하는 일 |
| --- | --- |
| 디자인 편집기 | 카드뉴스·전단지·상세페이지·배너를 템플릿에서 시작해 글·도형·사진으로 꾸미고 PNG/JPG/PDF로 내보냅니다. 여러 페이지, 실행 취소, 맞춤 안내선, 자동 저장 |
| 사진 여러 장 손질 | 여러 장의 크기·형식·화질을 한 번에 바꾸고, 글자 워터마크와 단색 배경 지우기를 적용해 ZIP으로 받습니다 |
| PDF 손질 | 합치기, 나누기·쪽 추출, 회전, 이미지→PDF, 쪽번호, 도장, 글자 추출 |

화면은 한국어와 영어를 지원합니다(설정에서 변경).

## 실행

```
npm install
npm run dev
```

| 명령 | 내용 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 후 `dist/`에 정적 파일 생성. 아무 정적 호스팅에나 올릴 수 있습니다 |
| `npm test` | 단위 테스트 |
| `npm run contrast` | 디자인 토큰의 글자·배경 대비(WCAG AA) 검사 |

## 구조

```
src/
  editor/      디자인 편집기 (상태·계산 로직·캔버스·내보내기)
  imagebatch/  사진 여러 장 손질
  pdftools/    PDF 손질
  shell/       홈, 새 디자인, 설정
  storage/     IndexedDB 저장, 프로젝트 파일, 백업
  ui/          공용 부품
  i18n/        한국어·영어 전환

## 만든 방식

이 분야의 일반적인 기능 구성만 참고해 처음부터 새로 썼습니다.
다른 프로그램의 코드, 에셋, 템플릿, 문구는 들어 있지 않습니다.

글꼴은 모두 SIL Open Font License 글꼴이며 Fontsource 패키지로 함께 묶입니다.
쓰는 라이브러리는 React, Konva, pdf-lib, pdf.js, fflate, Zustand, idb-keyval, Lucide입니다.

## 아직 없는 것 (기여 환영)

AI 배경 제거, 스캔 PDF 글자 인식, 아이콘·스티커, 사진 자르기·필터, QR 코드가 아직 없습니다.
이슈나 PR로 함께 만들어 주세요.

## English

Hongbo Studio is a local-first promo design kit for small shop owners and solo sellers:
a card-news / flyer / detail-page editor, a bulk photo editor, and PDF edits.
Everything runs in the browser. No server, no login, no external AI, and files never leave
your computer. UI in Korean and English. Contributions welcome.

## 라이선스

MIT
