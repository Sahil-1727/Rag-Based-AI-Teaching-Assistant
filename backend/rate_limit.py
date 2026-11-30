"""Small in-process request budget for the public question endpoint."""

from collections import OrderedDict, deque
from math import ceil
from threading import Lock
from time import monotonic


class QuestionLimiter:
    def __init__(self, per_client_minute=8, per_client_day=40, global_day=200):
        self.per_client_minute = per_client_minute
        self.per_client_day = per_client_day
        self.global_day = global_day
        self.clients = OrderedDict()
        self.global_requests = deque()
        self.lock = Lock()

    def check_and_record(self, client_id):
        """Return (allowed, retry_after_seconds) using rolling time windows."""
        now = monotonic()
        day = 24 * 60 * 60
        with self.lock:
            while self.global_requests and self.global_requests[0] <= now - day:
                self.global_requests.popleft()

            requests = self.clients.get(client_id)
            if requests is None:
                requests = deque()
                self.clients[client_id] = requests
            else:
                self.clients.move_to_end(client_id)
            while requests and requests[0] <= now - day:
                requests.popleft()

            recent = [timestamp for timestamp in requests if timestamp > now - 60]
            delays = []
            if len(recent) >= self.per_client_minute:
                delays.append(recent[-self.per_client_minute] + 60 - now)
            if len(requests) >= self.per_client_day:
                delays.append(requests[-self.per_client_day] + day - now)
            if len(self.global_requests) >= self.global_day:
                delays.append(self.global_requests[-self.global_day] + day - now)
            if delays:
                return False, max(1, ceil(max(delays)))

            requests.append(now)
            self.global_requests.append(now)
            # Bound memory if many different addresses visit the public service.
            while len(self.clients) > 2048:
                self.clients.popitem(last=False)
            return True, 0
