export const normalizeVaccineDiseaseName = (value: string): string => {
  if (!value) return '';

  let name = value
    .toLocaleLowerCase('vi')
    .replace(/\s+/g, ' ')
    .replace(/\([^)]*\)/g, '')
    .replace(/[-–—]/g, ' ')
    .trim();

  name = name
    .replace(/^vắc\s*xin\s+/, '')
    .replace(/^vaccine\s+/, '')
    .replace(/^bệnh\s+/, '')
    .replace(/^bệnh\s+do\s+/, '')
    .replace(/^viêm\s+/, '')
    .replace(/\s+do\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (/trái rạ|thủy đậu/.test(name)) return 'thủy đậu';
  if (/giời leo|zona|đau dây thần kinh hậu zona/.test(name)) return 'giời leo / đau dây thần kinh hậu zona';
  return name;
};
