// 한 페이지를 Konva 노드로 그린다. 편집 화면과 내보내기가 같은 코드를 써서 결과가 어긋나지 않는다.
import { useEffect, useRef } from 'react';
import { Ellipse, Group, Image as KImage, Line, Rect, Text } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { useAssetImage } from './assets';
import { useFontReady } from './fonts';
import { coverCrop, gradientPoints } from './ops';
import type { El, ImageEl, Page, Shadow, TextEl } from './types';

const HIT = 'rgba(0,0,0,0)';
const PLACEHOLDER = '#d9dde3';

function shadowProps(shadow: Shadow | null) {
  if (!shadow) return {};
  return { shadowColor: shadow.color, shadowBlur: shadow.blur, shadowOffsetX: shadow.offsetX, shadowOffsetY: shadow.offsetY, shadowOpacity: 0.4 };
}

export function PageBackground({ page, width, height }: { page: Page; width: number; height: number }) {
  const bg = page.background;
  if (bg.kind === 'solid') return <Rect name="bg" width={width} height={height} fill={bg.color} />;
  const { start, end } = gradientPoints(bg.angle, width, height);
  return <Rect name="bg" width={width} height={height} fillLinearGradientStartPoint={start} fillLinearGradientEndPoint={end} fillLinearGradientColorStops={[0, bg.from, 1, bg.to]} />;
}

function TextBody({ el, onMeasure }: { el: TextEl; onMeasure?: (id: string, height: number) => void }) {
  const ref = useRef<Konva.Text>(null);
  const ready = useFontReady(el.fontFamily, el.fontWeight, el.text);
  useEffect(() => {
    if (!onMeasure || !ref.current) return;
    const h = ref.current.height();
    if (Math.abs(h - el.height) > 0.5) onMeasure(el.id, h);
  });
  return (
    <Text
      ref={ref}
      text={el.text}
      width={el.width}
      // 글꼴이 오기 전에는 기본 글꼴로 그렸다가, 도착하면 이름이 바뀌면서 다시 그려진다.
      fontFamily={ready ? `"${el.fontFamily}", sans-serif` : 'sans-serif'}
      fontSize={el.fontSize}
      fontStyle={String(el.fontWeight)}
      fill={el.fill}
      align={el.align}
      lineHeight={el.lineHeight}
      letterSpacing={el.letterSpacing}
      {...shadowProps(el.shadow)}
    />
  );
}

function ImageBody({ el }: { el: ImageEl }) {
  const img = useAssetImage(el.assetId);
  if (!img || img === 'missing') return <Rect width={el.width} height={el.height} fill={PLACEHOLDER} cornerRadius={el.radius} />;
  return (
    <>
      <KImage image={img} width={el.width} height={el.height} crop={coverCrop(img.naturalWidth, img.naturalHeight, el.width, el.height)} cornerRadius={el.radius} {...shadowProps(el.shadow)} />
      {el.strokeWidth > 0 && <Rect width={el.width} height={el.height} cornerRadius={el.radius} stroke={el.stroke} strokeWidth={el.strokeWidth} listening={false} />}
    </>
  );
}

function Body({ el, onMeasure }: { el: El; onMeasure?: (id: string, height: number) => void }) {
  switch (el.type) {
    case 'text':
      return <TextBody el={el} onMeasure={onMeasure} />;
    case 'image':
      return <ImageBody el={el} />;
    case 'rect':
      return <Rect width={el.width} height={el.height} fill={el.fill} cornerRadius={Math.min(el.radius, el.width / 2, el.height / 2)} stroke={el.strokeWidth > 0 ? el.stroke : undefined} strokeWidth={el.strokeWidth} {...shadowProps(el.shadow)} />;
    case 'ellipse':
      return <Ellipse x={el.width / 2} y={el.height / 2} radiusX={el.width / 2} radiusY={el.height / 2} fill={el.fill} stroke={el.strokeWidth > 0 ? el.stroke : undefined} strokeWidth={el.strokeWidth} {...shadowProps(el.shadow)} />;
    case 'line':
      return <Line points={[0, el.height / 2, el.width, el.height / 2]} stroke={el.stroke} strokeWidth={el.strokeWidth} dash={el.dashed ? [el.strokeWidth * 3, el.strokeWidth * 2] : undefined} lineCap="round" {...shadowProps(el.shadow)} />;
  }
}

export type ElementHandlers = {
  onSelect?: (el: El, e: KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onEdit?: (el: El) => void;
  onDragStart?: (el: El, e: KonvaEventObject<DragEvent>) => void;
  onDragMove?: (el: El, e: KonvaEventObject<DragEvent>) => void;
  onDragEnd?: (el: El, e: KonvaEventObject<DragEvent>) => void;
  onMeasure?: (id: string, height: number) => void;
};

type ElementNodeProps = { el: El; interactive: boolean; hideBody?: boolean; handlers?: ElementHandlers };

export function ElementNode({ el, interactive, hideBody, handlers }: ElementNodeProps) {
  return (
    <Group
      id={el.id}
      name="el"
      x={el.x}
      y={el.y}
      rotation={el.rotation}
      opacity={el.opacity}
      visible={!el.hidden}
      listening={interactive}
      draggable={interactive && !el.locked}
      onMouseDown={(e) => handlers?.onSelect?.(el, e)}
      onTouchStart={(e) => handlers?.onSelect?.(el, e)}
      onDblClick={() => handlers?.onEdit?.(el)}
      onDblTap={() => handlers?.onEdit?.(el)}
      onDragStart={(e) => handlers?.onDragStart?.(el, e)}
      onDragMove={(e) => handlers?.onDragMove?.(el, e)}
      onDragEnd={(e) => handlers?.onDragEnd?.(el, e)}
    >
      {/* 상자 전체를 잡을 수 있게 하고, 변형 핸들이 이 크기를 기준으로 잡히게 한다. */}
      <Rect width={el.width} height={el.height} fill={HIT} />
      <Group visible={!hideBody} listening={false}>
        <Body el={el} onMeasure={handlers?.onMeasure} />
      </Group>
    </Group>
  );
}

/** 내보내기와 썸네일용: 손잡이도 상호작용도 없는 페이지 한 장. */
export function StaticPage({ page, width, height }: { page: Page; width: number; height: number }) {
  return (
    <>
      <PageBackground page={page} width={width} height={height} />
      {page.elements.map((el) => (
        <ElementNode key={el.id} el={el} interactive={false} />
      ))}
    </>
  );
}
