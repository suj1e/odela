package hc

import "time"

func (c *Client) eventBackoffBase() time.Duration {
	if c.EventBackoff > 0 {
		return c.EventBackoff
	}
	return defaultEventBackoff
}

func (c *Client) heartbeatTimeout() time.Duration {
	if c.Heartbeat > 0 {
		return c.Heartbeat
	}
	return defaultEventTimeout
}

// subscribeTimeout bounds the initial hc events.subscribe handshake. It is
// intentionally independent from the post-subscribe heartbeat watchdog:
// spawning hc connect and receiving the first snapshot can legitimately take
// longer than a short heartbeat interval (and heartbeats only exist after the
// subscription is established).
func (c *Client) subscribeTimeout() time.Duration {
	timeout := minSubscribeHandshake
	if t := c.timeoutFor(MethodEventsSubscribe); t > timeout {
		timeout = t
	}
	if idle := c.heartbeatTimeout(); idle > timeout {
		timeout = idle
	}
	return timeout
}
