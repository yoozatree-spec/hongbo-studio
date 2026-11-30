export type Preset = {
  id: string;
  width: number;
  height: number;
  /** 인쇄용이면 dpi. PDF로 낼 때 실제 종이 크기를 맞추는 데 쓴다. */
  dpi?: number;
  /** 한 프로젝트에 여러 장을 만드는 게 보통인 규격 */
  multiPage?: boolean;
  label: { ko: string; en: string };
  note: { ko: string; en: string };
};

export const PRESETS: Preset[] = [
  { id: 'card-4x5', width: 1080, height: 1350, multiPage: true, label: { ko: '카드뉴스 세로', en: 'Carousel portrait' }, note: { ko: '인스타그램 피드에 가장 크게 보여요', en: 'Largest in the Instagram feed' } },
  { id: 'card-1x1', width: 1080, height: 1080, multiPage: true, label: { ko: '카드뉴스 정사각', en: 'Carousel square' }, note: { ko: '어느 SNS에나 무난해요', en: 'Works on every network' } },
  { id: 'story', width: 1080, height: 1920, label: { ko: '스토리 · 쇼츠 표지', en: 'Story / Shorts cover' }, note: { ko: '세로로 꽉 차는 화면', en: 'Full vertical screen' } },
  { id: 'flyer-a4', width: 2480, height: 3508, dpi: 300, label: { ko: '전단지 A4', en: 'Flyer A4' }, note: { ko: '인쇄용 300dpi', en: 'Print-ready at 300 dpi' } },
  { id: 'flyer-a5', width: 1748, height: 2480, dpi: 300, label: { ko: '전단지 A5', en: 'Flyer A5' }, note: { ko: '작은 전단 · 메뉴판', en: 'Small handout or menu' } },
  { id: 'detail', width: 860, height: 3000, label: { ko: '상세페이지', en: 'Product detail page' }, note: { ko: '쇼핑몰 상품 설명용 긴 이미지', en: 'Long image for a shop listing' } },
  { id: 'banner', width: 1200, height: 628, label: { ko: '가로 배너', en: 'Wide banner' }, note: { ko: '링크 미리보기 · 광고 이미지', en: 'Link preview or ad image' } },
  { id: 'thumb', width: 1280, height: 720, label: { ko: '영상 썸네일', en: 'Video thumbnail' }, note: { ko: '16:9', en: '16:9' } },
];

export function findPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
