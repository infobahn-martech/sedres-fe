import moment from 'moment';

export const formatDate = (value) => (value ? moment(value).format('DD/MM/YYYY') : '-');

export const toOptions = (list) => (list ?? []).map(({ key, label }) => ({ value: key, label }));

export const labelOf = (list, key) => list?.find((item) => item.key === key)?.label ?? key ?? '-';

export const column = (name, selector, render) => ({
  name,
  selector,
  thclass: 'tb-head',
  contentClass: 'table-content',
  ...(render && { cell: ({ row }) => render(row) }),
});
