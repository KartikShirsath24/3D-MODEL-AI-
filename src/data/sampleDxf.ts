/**
 * Generates a clean, standards-compliant ASCII AutoCAD DXF sample floor plan
 * so users can test real CAD vector importing right away without needing an external file.
 */
export function buildSampleDxfContent(): string {
  const lines: string[] = [
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1015',
    '9', '$INSUNITS', '70', '6',
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'ENTITIES',
  ];

  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    lines.push(
      '0', 'LINE',
      '8', layer,
      '10', x1.toFixed(3),
      '20', y1.toFixed(3),
      '30', '0.0',
      '11', x2.toFixed(3),
      '21', y2.toFixed(3),
      '31', '0.0'
    );
  };

  const addText = (layer: string, x: number, y: number, text: string) => {
    lines.push(
      '0', 'TEXT',
      '8', layer,
      '10', x.toFixed(3),
      '20', y.toFixed(3),
      '30', '0.0',
      '40', '0.45',
      '1', text
    );
  };

  // Outer perimeter (15.0m x 10.0m) in meters
  addLine('A-WALL', 0, 0, 15, 0);
  addLine('A-WALL', 15, 0, 15, 10);
  addLine('A-WALL', 15, 10, 0, 10);
  addLine('A-WALL', 0, 10, 0, 0);

  // Horizontal central partition with doorway gaps
  addLine('A-WALL', 0, 5.2, 2.8, 5.2);
  addLine('A-WALL', 4.1, 5.2, 7.6, 5.2);
  addLine('A-WALL', 8.9, 5.2, 11.4, 5.2);
  addLine('A-WALL', 12.6, 5.2, 15, 5.2);

  // South row vertical partitions (Living | Dining | Primary Bedroom)
  addLine('A-WALL', 6.0, 5.2, 6.0, 7.4);
  addLine('A-WALL', 6.0, 8.7, 6.0, 10.0);
  addLine('A-WALL', 10.2, 5.2, 10.2, 7.6);
  addLine('A-WALL', 10.2, 8.9, 10.2, 10.0);

  // North row vertical partitions (Study | Kitchen | Bath)
  addLine('A-WALL', 4.6, 0, 4.6, 2.2);
  addLine('A-WALL', 4.6, 3.5, 4.6, 5.2);
  addLine('A-WALL', 10.6, 0, 10.6, 2.2);
  addLine('A-WALL', 10.6, 3.5, 10.6, 5.2);

  // Room labels
  addText('A-TEXT', 3.0, 7.6, 'LIVING ROOM');
  addText('A-TEXT', 8.1, 7.6, 'DINING');
  addText('A-TEXT', 12.6, 7.6, 'MASTER BEDROOM');
  addText('A-TEXT', 2.3, 2.6, 'STUDY OFFICE');
  addText('A-TEXT', 7.6, 2.6, 'KITCHEN');
  addText('A-TEXT', 12.8, 2.6, 'BATHROOM');

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}
