import { useEffect, useState } from 'react';
import moment from 'moment';
import PropTypes from 'prop-types';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import useMwpReminderReducer from '../../store/MwpReminderReducer';
import '../../design/scss/pages/mwp-management/mwp-management.scss';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EVENTS_PER_DAY = 2;

// `port` and `entity` are names; the endpoint only takes a date range, so they filter here.
function CalendarTab({ className = 'container-fluid', port, entity }) {
  const { responses, loading, getCalendar } = useMwpReminderReducer();
  const [month, setMonth] = useState(() => moment().format('YYYY-MM'));
  const [openDate, setOpenDate] = useState(null);
  const start = moment(month, 'YYYY-MM');
  const today = moment().format('YYYY-MM-DD');

  useEffect(() => {
    const first = moment(month, 'YYYY-MM');
    getCalendar({
      from: first.format('YYYY-MM-DD'),
      to: first.clone().endOf('month').format('YYYY-MM-DD'),
    });
  }, [month, getCalendar]);

  const events = (responses.calendar?.data ?? []).filter(
    (event) => (!port || event.port === port) && (!entity || event.billing_entity === entity)
  );
  const days = Array.from({ length: start.daysInMonth() }, (_, i) =>
    start.clone().add(i, 'days').format('YYYY-MM-DD')
  );
  const shift = (step) => setMonth(start.clone().add(step, 'month').format('YYYY-MM'));

  return (
    <div className={className}>
      <div className="mwp-filters">
        <button type="button" className="btn btn-outline" onClick={() => shift(-1)} aria-label="Previous month">
          <FiChevronLeft />
        </button>
        <button type="button" className="btn btn-outline" onClick={() => shift(1)} aria-label="Next month">
          <FiChevronRight />
        </button>
        <h3 className="mwp-calendar__title">{start.format('MMMM YYYY')}</h3>
        {loading.calendar && <span className="spinner-border spinner-border-sm" role="status" />}
        <button type="button" className="btn btn-outline ms-auto" onClick={() => setMonth(today.slice(0, 7))}>
          Today
        </button>
      </div>
      <div className="mwp-calendar">
        {WEEKDAYS.map((day) => (
          <div key={day} className="mwp-calendar__weekday">
            {day}
          </div>
        ))}
        {Array.from({ length: start.day() }, (_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {days.map((date) => {
          const dayEvents = events.filter((event) => event.date === date);
          const shown = openDate === date ? dayEvents : dayEvents.slice(0, EVENTS_PER_DAY);
          return (
            <div key={date} className="mwp-calendar__day">
              <span className={date === today ? 'mwp-calendar__today' : undefined}>
                {Number(date.slice(-2))}
              </span>
              {shown.map((event) => (
                <div
                  key={event.mwp_id}
                  className={`mwp-badge mwp-badge--${event.status}`}
                  title={`${event.vessel_name} - ${event.billing_entity} - ${event.mwp_number}`}
                >
                  {event.vessel_name}
                </div>
              ))}
              {dayEvents.length > shown.length && (
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setOpenDate(date)}>
                  +{dayEvents.length - shown.length} more
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

CalendarTab.propTypes = {
  className: PropTypes.string,
  port: PropTypes.string,
  entity: PropTypes.string,
};

export default CalendarTab;
