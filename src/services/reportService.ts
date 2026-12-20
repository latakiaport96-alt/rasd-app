import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  type TableVerticalAlign,
  VerticalAlignTable,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import { STATUS_META, type Department, type FieldObservation, type User } from '../types';
import { formatArabicDate, formatArabicDateTime } from '../utils/dateUtils';

const ARABIC_FONT = 'Cairo';
const NAVY_HEX = '0F2A4A';
const LIGHT_NAVY_HEX = 'EAF0F7';
const BORDER_HEX = 'CBD5E1';
const TEXT_MUTED_HEX = '475569';

/**
 * Generates a formatted Arabic WhatsApp daily report containing ONLY approved
 * observations for the selected date, grouped cleanly by department.
 */
export function generateWhatsAppDailyReport(
  dateKey: string,
  observations: FieldObservation[],
  departments: Department[],
  includeLocationLink = true
): { text: string; totalCount: number; departmentCounts: Array<{ name: string; count: number }> } {
  const approvedToday = observations.filter(
    (obs) => obs.observationDate === dateKey && obs.status === 'approved'
  );

  const lines: string[] = [];
  lines.push('*دائرة الإنشاءات — فريق المراقبة والمتابعة والتقييم*');
  lines.push(`*التقرير الميداني اليومي (الملاحظات المعتمدة)*`);
  lines.push(`التاريخ: ${formatArabicDate(dateKey)}`);
  lines.push(`إجمالي الملاحظات المعتمدة: ${approvedToday.length}`);
  lines.push('────────────────────');

  const departmentCounts: Array<{ name: string; count: number }> = [];

  if (approvedToday.length === 0) {
    lines.push('لا توجد ملاحظات معتمدة مسجلة لهذا اليوم حتى الآن.');
  } else {
    departments.forEach((dept) => {
      const deptItems = approvedToday.filter((obs) => obs.departmentId === dept.id);
      departmentCounts.push({ name: dept.name, count: deptItems.length });
      if (deptItems.length === 0) return;

      lines.push('');
      lines.push(`*${dept.name} (${deptItems.length})*`);

      deptItems.forEach((item, index) => {
        lines.push(`${index + 1}) *المشروع:* ${item.projectName}`);
        lines.push(`   • الشركة المنفذة: ${item.contractorName}`);
        lines.push(`   • المهندس المشرف: ${item.supervisorEngineer}`);
        lines.push(`   • الملاحظة: ${item.noteText}`);
        if (item.locationText) {
          lines.push(`   • الموقع: ${item.locationText}`);
        }
        if (includeLocationLink && item.coordinates) {
          lines.push(
            `   • الإحداثيات: https://maps.google.com/?q=${item.coordinates.latitude.toFixed(5)},${item.coordinates.longitude.toFixed(5)}`
          );
        }
        lines.push(`   • الراصد: ${item.observerName}`);
        if (index < deptItems.length - 1) {
          lines.push('');
        }
      });
    });

    // Catch any observation referencing a removed/unknown department
    const knownDeptIds = new Set(departments.map((d) => d.id));
    const orphaned = approvedToday.filter((obs) => !knownDeptIds.has(obs.departmentId));
    if (orphaned.length > 0) {
      lines.push('');
      lines.push(`*أقسام أخرى (${orphaned.length})*`);
      orphaned.forEach((item, idx) => {
        lines.push(`${idx + 1}) *المشروع:* ${item.projectName}`);
        lines.push(`   • الملاحظة: ${item.noteText}`);
      });
    }
  }

  lines.push('');
  lines.push('────────────────────');
  lines.push('أُعد التقرير عبر نظام رصد الإنشاءات');

  return {
    text: lines.join('\n'),
    totalCount: approvedToday.length,
    departmentCounts,
  };
}

interface ImageBytesResult {
  data: Uint8Array;
  type: 'jpg' | 'png';
  width: number;
  height: number;
}

/**
 * Loads an observation image (Data URL or bundled local asset path) and converts it
 * to a normalized JPEG byte array with bounded dimensions for embedding into .docx.
 */
async function loadImageForDocx(src: string): Promise<ImageBytesResult | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image load failed'));
      el.src = src;
    });

    const maxW = 600;
    const maxH = 420;
    let w = img.naturalWidth || 400;
    let h = img.naturalHeight || 300;
    const ratio = Math.min(maxW / w, maxH / h, 1);
    w = Math.round(w * ratio);
    h = Math.round(h * ratio);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.78)
    );
    if (!blob) return null;
    const buffer = await blob.arrayBuffer();

    // Display size inside Word table cell (in px at ~96dpi)
    const displayMaxW = 190;
    const displayMaxH = 140;
    const dRatio = Math.min(displayMaxW / w, displayMaxH / h, 1);

    return {
      data: new Uint8Array(buffer),
      type: 'jpg',
      width: Math.max(80, Math.round(w * dRatio)),
      height: Math.max(60, Math.round(h * dRatio)),
    };
  } catch {
    return null;
  }
}

function rtlParagraph(
  text: string,
  options: {
    bold?: boolean;
    size?: number;
    color?: string;
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spacingBefore?: number;
    spacingAfter?: number;
    heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel];
  } = {}
): Paragraph {
  return new Paragraph({
    bidirectional: true,
    heading: options.heading,
    alignment: options.alignment ?? AlignmentType.RIGHT,
    spacing: {
      before: options.spacingBefore ?? 0,
      after: options.spacingAfter ?? 60,
    },
    children: [
      new TextRun({
        text,
        bold: options.bold ?? false,
        size: options.size ?? 20, // half-points (20 = 10pt)
        color: options.color ?? '0F172A',
        font: ARABIC_FONT,
        rightToLeft: true,
      }),
    ],
  });
}

function cellBorder(color = BORDER_HEX) {
  return {
    top: { style: BorderStyle.SINGLE, size: 4, color },
    bottom: { style: BorderStyle.SINGLE, size: 4, color },
    left: { style: BorderStyle.SINGLE, size: 4, color },
    right: { style: BorderStyle.SINGLE, size: 4, color },
  };
}

function createTextCell(
  paragraphs: Paragraph[],
  widthPercent: number,
  options: { fill?: string; valign?: TableVerticalAlign } = {}
): TableCell {
  return new TableCell({
    width: { size: widthPercent, type: WidthType.PERCENTAGE },
    verticalAlign: options.valign ?? VerticalAlignTable.TOP,
    shading: options.fill ? { fill: options.fill, type: ShadingType.CLEAR } : undefined,
    borders: cellBorder(),
    margins: { top: 100, bottom: 100, left: 110, right: 110 },
    children: paragraphs,
  });
}

export interface ExportWordReportParams {
  fromDate: string;
  toDate: string;
  observations: FieldObservation[];
  departments: Department[];
  onlyApproved: boolean;
  generatedBy: User;
  reportTitle?: string;
}

export async function exportWordReport({
  fromDate,
  toDate,
  observations,
  departments,
  onlyApproved,
  generatedBy,
  reportTitle,
}: ExportWordReportParams): Promise<{ count: number; fileName: string }> {
  const filtered = observations
    .filter((obs) => {
      if (obs.observationDate < fromDate || obs.observationDate > toDate) return false;
      if (onlyApproved && obs.status !== 'approved') return false;
      return true;
    })
    .sort((a, b) => a.observationDate.localeCompare(b.observationDate));

  const approvedCount = filtered.filter((o) => o.status === 'approved').length;
  const pendingCount = filtered.filter((o) => o.status === 'pending_review').length;
  const needsEditCount = filtered.filter((o) => o.status === 'needs_edit').length;

  const titleText = reportTitle?.trim() || 'تقرير المتابعة والتقييم الدوري';

  const docChildren: Array<Paragraph | Table> = [];

  // Title banner
  docChildren.push(
    new Table({
      visuallyRightToLeft: true,
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { fill: NAVY_HEX, type: ShadingType.CLEAR },
              borders: cellBorder(NAVY_HEX),
              margins: { top: 220, bottom: 220, left: 220, right: 220 },
              children: [
                rtlParagraph('دائرة الإنشاءات — قسم المراقبة والمتابعة والتقييم', {
                  bold: true,
                  size: 26,
                  color: 'FFFFFF',
                  alignment: AlignmentType.CENTER,
                  spacingAfter: 60,
                }),
                rtlParagraph(titleText, {
                  bold: true,
                  size: 32,
                  color: 'FFFFFF',
                  alignment: AlignmentType.CENTER,
                  spacingAfter: 80,
                }),
                rtlParagraph(
                  `الفترة: من ${formatArabicDate(fromDate, false)} إلى ${formatArabicDate(toDate, false)}`,
                  {
                    size: 20,
                    color: 'CBD5E1',
                    alignment: AlignmentType.CENTER,
                    spacingAfter: 40,
                  }
                ),
                rtlParagraph(
                  `أعده: ${generatedBy.name} · تاريخ الإصدار: ${formatArabicDateTime(new Date().toISOString())}`,
                  {
                    size: 18,
                    color: 'CBD5E1',
                    alignment: AlignmentType.CENTER,
                    spacingAfter: 0,
                  }
                ),
              ],
            }),
          ],
        }),
      ],
    })
  );

  docChildren.push(rtlParagraph('', { spacingAfter: 160 }));

  // Summary Statistics Section
  docChildren.push(
    rtlParagraph('أولاً: الملخص الإحصائي للنشاط', {
      bold: true,
      size: 26,
      color: NAVY_HEX,
      spacingBefore: 80,
      spacingAfter: 100,
    })
  );

  docChildren.push(
    new Table({
      visuallyRightToLeft: true,
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            createTextCell(
              [
                rtlParagraph('إجمالي الملاحظات', {
                  bold: true,
                  size: 18,
                  color: TEXT_MUTED_HEX,
                  alignment: AlignmentType.CENTER,
                }),
                rtlParagraph(String(filtered.length), {
                  bold: true,
                  size: 32,
                  color: NAVY_HEX,
                  alignment: AlignmentType.CENTER,
                  spacingAfter: 0,
                }),
              ],
              25,
              { fill: LIGHT_NAVY_HEX }
            ),
            createTextCell(
              [
                rtlParagraph('معتمدة', {
                  bold: true,
                  size: 18,
                  color: '15803D',
                  alignment: AlignmentType.CENTER,
                }),
                rtlParagraph(String(approvedCount), {
                  bold: true,
                  size: 32,
                  color: '15803D',
                  alignment: AlignmentType.CENTER,
                  spacingAfter: 0,
                }),
              ],
              25,
              { fill: 'F0FDF4' }
            ),
            createTextCell(
              [
                rtlParagraph('بانتظار المراجعة', {
                  bold: true,
                  size: 18,
                  color: 'B45309',
                  alignment: AlignmentType.CENTER,
                }),
                rtlParagraph(String(pendingCount), {
                  bold: true,
                  size: 32,
                  color: 'B45309',
                  alignment: AlignmentType.CENTER,
                  spacingAfter: 0,
                }),
              ],
              25,
              { fill: 'FFFBEB' }
            ),
            createTextCell(
              [
                rtlParagraph('تحتاج تعديل', {
                  bold: true,
                  size: 18,
                  color: 'B91C1C',
                  alignment: AlignmentType.CENTER,
                }),
                rtlParagraph(String(needsEditCount), {
                  bold: true,
                  size: 32,
                  color: 'B91C1C',
                  alignment: AlignmentType.CENTER,
                  spacingAfter: 0,
                }),
              ],
              25,
              { fill: 'FEF2F2' }
            ),
          ],
        }),
      ],
    })
  );

  docChildren.push(rtlParagraph('', { spacingAfter: 120 }));

  // Department Breakdown Table
  const breakdownRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        createTextCell(
          [rtlParagraph('القسم الرئيسي', { bold: true, size: 19, color: 'FFFFFF' })],
          40,
          { fill: NAVY_HEX }
        ),
        createTextCell(
          [
            rtlParagraph('الإجمالي', {
              bold: true,
              size: 19,
              color: 'FFFFFF',
              alignment: AlignmentType.CENTER,
            }),
          ],
          15,
          { fill: NAVY_HEX }
        ),
        createTextCell(
          [
            rtlParagraph('معتمدة', {
              bold: true,
              size: 19,
              color: 'FFFFFF',
              alignment: AlignmentType.CENTER,
            }),
          ],
          15,
          { fill: NAVY_HEX }
        ),
        createTextCell(
          [
            rtlParagraph('بانتظار المراجعة', {
              bold: true,
              size: 19,
              color: 'FFFFFF',
              alignment: AlignmentType.CENTER,
            }),
          ],
          15,
          { fill: NAVY_HEX }
        ),
        createTextCell(
          [
            rtlParagraph('تحتاج تعديل', {
              bold: true,
              size: 19,
              color: 'FFFFFF',
              alignment: AlignmentType.CENTER,
            }),
          ],
          15,
          { fill: NAVY_HEX }
        ),
      ],
    }),
  ];

  departments.forEach((dept) => {
    const items = filtered.filter((o) => o.departmentId === dept.id);
    breakdownRows.push(
      new TableRow({
        children: [
          createTextCell([rtlParagraph(dept.name, { bold: true, size: 19 })], 40),
          createTextCell(
            [rtlParagraph(String(items.length), { size: 19, alignment: AlignmentType.CENTER })],
            15
          ),
          createTextCell(
            [
              rtlParagraph(String(items.filter((i) => i.status === 'approved').length), {
                size: 19,
                color: '15803D',
                alignment: AlignmentType.CENTER,
              }),
            ],
            15
          ),
          createTextCell(
            [
              rtlParagraph(String(items.filter((i) => i.status === 'pending_review').length), {
                size: 19,
                color: 'B45309',
                alignment: AlignmentType.CENTER,
              }),
            ],
            15
          ),
          createTextCell(
            [
              rtlParagraph(String(items.filter((i) => i.status === 'needs_edit').length), {
                size: 19,
                color: 'B91C1C',
                alignment: AlignmentType.CENTER,
              }),
            ],
            15
          ),
        ],
      })
    );
  });

  docChildren.push(
    new Table({
      visuallyRightToLeft: true,
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: breakdownRows,
    })
  );

  docChildren.push(rtlParagraph('', { spacingAfter: 160 }));
  docChildren.push(
    rtlParagraph('ثانياً: تفاصيل الملاحظات الميدانية حسب الأقسام', {
      bold: true,
      size: 26,
      color: NAVY_HEX,
      spacingBefore: 120,
      spacingAfter: 100,
    })
  );

  if (filtered.length === 0) {
    docChildren.push(
      rtlParagraph('لا توجد ملاحظات مطابقة للفترة والخيارات المحددة.', {
        size: 20,
        color: TEXT_MUTED_HEX,
      })
    );
  } else {
    for (const dept of departments) {
      const deptItems = filtered.filter((o) => o.departmentId === dept.id);
      if (deptItems.length === 0) continue;

      docChildren.push(
        rtlParagraph(`${dept.name} (${deptItems.length} ملاحظة)`, {
          bold: true,
          size: 23,
          color: NAVY_HEX,
          spacingBefore: 160,
          spacingAfter: 80,
        })
      );

      const rows: TableRow[] = [
        new TableRow({
          tableHeader: true,
          children: [
            createTextCell(
              [
                rtlParagraph('#', {
                  bold: true,
                  size: 18,
                  color: 'FFFFFF',
                  alignment: AlignmentType.CENTER,
                }),
              ],
              6,
              { fill: NAVY_HEX }
            ),
            createTextCell(
              [rtlParagraph('المشروع والشركة والمشرف', { bold: true, size: 18, color: 'FFFFFF' })],
              24,
              { fill: NAVY_HEX }
            ),
            createTextCell(
              [rtlParagraph('نص الملاحظة والموقع', { bold: true, size: 18, color: 'FFFFFF' })],
              34,
              { fill: NAVY_HEX }
            ),
            createTextCell(
              [rtlParagraph('الحالة والراصد', { bold: true, size: 18, color: 'FFFFFF' })],
              14,
              { fill: NAVY_HEX }
            ),
            createTextCell(
              [
                rtlParagraph('الصور المرفقة', {
                  bold: true,
                  size: 18,
                  color: 'FFFFFF',
                  alignment: AlignmentType.CENTER,
                }),
              ],
              22,
              { fill: NAVY_HEX }
            ),
          ],
        }),
      ];

      for (let i = 0; i < deptItems.length; i += 1) {
        const obs = deptItems[i];
        const statusInfo = STATUS_META[obs.status];

        const noteParagraphs: Paragraph[] = [
          rtlParagraph(obs.noteText, { size: 18, spacingAfter: 60 }),
        ];
        if (obs.locationText) {
          noteParagraphs.push(
            rtlParagraph(`الموقع: ${obs.locationText}`, {
              size: 16,
              color: TEXT_MUTED_HEX,
              spacingAfter: 30,
            })
          );
        }
        if (obs.coordinates) {
          noteParagraphs.push(
            rtlParagraph(
              `GPS: ${obs.coordinates.latitude.toFixed(5)}, ${obs.coordinates.longitude.toFixed(5)}`,
              {
                size: 15,
                color: TEXT_MUTED_HEX,
                spacingAfter: 30,
              }
            )
          );
        }
        if (obs.reviewNote) {
          noteParagraphs.push(
            rtlParagraph(`ملاحظة رئيس القسم: ${obs.reviewNote}`, {
              size: 16,
              color: statusInfo.hex.replace('#', ''),
              spacingAfter: 0,
            })
          );
        }

        const photoParagraphs: Paragraph[] = [];
        const imgsToEmbed = obs.images.slice(0, 2);
        for (const img of imgsToEmbed) {
          const loaded = await loadImageForDocx(img.dataUrl);
          if (loaded) {
            photoParagraphs.push(
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 60 },
                children: [
                  new ImageRun({
                    data: loaded.data,
                    type: loaded.type,
                    transformation: {
                      width: loaded.width,
                      height: loaded.height,
                    },
                  }),
                ],
              })
            );
          }
        }
        if (obs.images.length > 2) {
          photoParagraphs.push(
            rtlParagraph(`(+${obs.images.length - 2} صور إضافية)`, {
              size: 15,
              color: TEXT_MUTED_HEX,
              alignment: AlignmentType.CENTER,
              spacingAfter: 0,
            })
          );
        }
        if (photoParagraphs.length === 0) {
          photoParagraphs.push(
            rtlParagraph('لا توجد صور', {
              size: 16,
              color: TEXT_MUTED_HEX,
              alignment: AlignmentType.CENTER,
              spacingAfter: 0,
            })
          );
        }

        rows.push(
          new TableRow({
            children: [
              createTextCell(
                [
                  rtlParagraph(String(i + 1), {
                    bold: true,
                    size: 18,
                    alignment: AlignmentType.CENTER,
                  }),
                ],
                6,
                { valign: VerticalAlignTable.CENTER }
              ),
              createTextCell(
                [
                  rtlParagraph(obs.projectName, { bold: true, size: 18, spacingAfter: 40 }),
                  rtlParagraph(`الشركة: ${obs.contractorName}`, {
                    size: 16,
                    color: TEXT_MUTED_HEX,
                    spacingAfter: 25,
                  }),
                  rtlParagraph(`المشرف: ${obs.supervisorEngineer}`, {
                    size: 16,
                    color: TEXT_MUTED_HEX,
                    spacingAfter: 0,
                  }),
                ],
                24
              ),
              createTextCell(noteParagraphs, 34),
              createTextCell(
                [
                  rtlParagraph(statusInfo.label, {
                    bold: true,
                    size: 17,
                    color: statusInfo.hex.replace('#', ''),
                    spacingAfter: 40,
                  }),
                  rtlParagraph(obs.observerName, { size: 16, spacingAfter: 25 }),
                  rtlParagraph(formatArabicDate(obs.observationDate, false), {
                    size: 15,
                    color: TEXT_MUTED_HEX,
                    spacingAfter: 0,
                  }),
                ],
                14
              ),
              createTextCell(photoParagraphs, 22, { valign: VerticalAlignTable.CENTER }),
            ],
          })
        );
      }

      docChildren.push(
        new Table({
          visuallyRightToLeft: true,
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 680, right: 680 },
          },
        },
        headers: {
          default: new Header({
            children: [
              rtlParagraph('دائرة الإنشاءات — فريق المراقبة والمتابعة والتقييم', {
                size: 16,
                color: TEXT_MUTED_HEX,
                alignment: AlignmentType.RIGHT,
                spacingAfter: 40,
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                bidirectional: true,
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'صفحة ',
                    font: ARABIC_FONT,
                    size: 16,
                    color: TEXT_MUTED_HEX,
                    rightToLeft: true,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: ARABIC_FONT,
                    size: 16,
                    color: TEXT_MUTED_HEX,
                  }),
                  new TextRun({
                    text: ' من ',
                    font: ARABIC_FONT,
                    size: 16,
                    color: TEXT_MUTED_HEX,
                    rightToLeft: true,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: ARABIC_FONT,
                    size: 16,
                    color: TEXT_MUTED_HEX,
                  }),
                ],
              }),
            ],
          }),
        },
        children: docChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = `تقرير_رصد_الإنشاءات_${fromDate}_إلى_${toDate}.docx`;
  saveAs(blob, fileName);
  return { count: filtered.length, fileName };
}
