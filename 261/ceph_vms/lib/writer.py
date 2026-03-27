"""
线程安全 CSV 写入器。
"""
import csv
import os
import threading


class CSVWriter:
    def __init__(self, path, fieldnames):
        self._path = path
        self._fieldnames = fieldnames
        self._lock = threading.Lock()
        # 文件不存在时写入表头
        write_header = not os.path.exists(path)
        self._f = open(path, 'a', newline='', encoding='utf-8')
        self._writer = csv.DictWriter(self._f, fieldnames=fieldnames, extrasaction='ignore')
        if write_header:
            self._writer.writeheader()
            self._f.flush()

    def write_row(self, row):
        with self._lock:
            self._writer.writerow(row)
            self._f.flush()

    def close(self):
        self._f.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()
