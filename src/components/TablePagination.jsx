import { Fragment } from 'react';
import PropTypes from 'prop-types';

import '../design/scss/table-common.scss';

import nextIcon from '../assets/images/right.svg';
import prevIcon from '../assets/images/left.svg';

const getNumbersToShow = (totalPages, currentPage) => {
  const pageNumbers = [];
  for (let i = 1; i <= totalPages; i += 1) {
    if (
      i === 1 ||
      i === totalPages ||
      Math.abs(currentPage - i) < 3 ||
      i === currentPage
    ) {
      pageNumbers.push(i);
    }
  }
  return pageNumbers;
};

const getPageStart = (currentPage, limit) =>
  currentPage === 1 ? 1 : limit * (currentPage - 1) + 1;

const getPageEnd = (currentPage, limit, count) => {
  const end = limit * currentPage;
  return end > count ? count : end;
};

// The system's common pagination bar, shared by CustomTable and other tables.
function TablePagination({ currentPage, limit, count, totalPages, isLoading, onPageChange }) {
  const numbersToShow = getNumbersToShow(totalPages, currentPage);
  const pageStart = getPageStart(currentPage, limit);
  const pageEnd = isLoading ? ' ' : getPageEnd(currentPage, limit, count);

  const handlePrev = () => {
    if (currentPage > 1) onPageChange(currentPage - 1);
  };

  const handleNext = () => {
    if (currentPage < totalPages) onPageChange(currentPage + 1);
  };

  const handlePage = (pageNum) => {
    if (currentPage !== pageNum) onPageChange(pageNum);
  };

  return (
    <div className="container-fluid paginations">
      <div className="row">
        <div className="pagination-iiner d-flex">
          {!!count && (
            <div className="result-txt">{`Showing ${pageStart} to ${pageEnd} of ${count} entries`}</div>
          )}
          <nav aria-label="Page navigation example">
            <ul className="pagination justify-content-center">
              {/* Previous Button */}
              <li
                className={`page-item${currentPage === 1 ? ' disabled' : ''}`}
                onClick={currentPage > 1 ? () => handlePrev() : undefined}
              >
                <a
                  className="page-link"
                  href="#"
                  aria-label="Previous"
                  onClick={(e) => e.preventDefault()}
                >
                  <img src={prevIcon} alt="" />
                </a>
              </li>
              {/* Page Numbers */}
              {numbersToShow.map((num, idx) => {
                const isFirstPage = idx === 0;
                const gap =
                  !isFirstPage && num - numbersToShow[idx - 1] > 1
                    ? true
                    : false;
                return (
                  <Fragment key={`pg${num}`}>
                    {gap && (
                      <li className="page-item disabled">
                        <a
                          href="#"
                          className="page-link cursor-pointer link-dots"
                          onClick={(e) => e.preventDefault()}
                        >
                          ...
                        </a>
                      </li>
                    )}
                    <li
                      className={`page-item${num === currentPage ? ' active' : ''}`}
                      onClick={
                        num === currentPage ? undefined : () => handlePage(num)
                      }
                    >
                      <a
                        href="#"
                        className="page-link"
                        onClick={(e) => e.preventDefault()}
                      >
                        {num}
                      </a>
                    </li>
                  </Fragment>
                );
              })}
              {/* Next Button */}
              <li
                className={`page-item${currentPage === totalPages ? ' disabled' : ''
                  }`}
                onClick={
                  currentPage < totalPages ? () => handleNext() : undefined
                }
              >
                <a
                  href="#"
                  className="page-link"
                  aria-label="Next"
                  onClick={(e) => e.preventDefault()}
                >
                  <img src={nextIcon} alt="" />
                </a>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </div>
  );
}

TablePagination.propTypes = {
  currentPage: PropTypes.number.isRequired,
  limit: PropTypes.number.isRequired,
  count: PropTypes.number.isRequired,
  totalPages: PropTypes.number.isRequired,
  isLoading: PropTypes.bool,
  onPageChange: PropTypes.func.isRequired,
};

export default TablePagination;
