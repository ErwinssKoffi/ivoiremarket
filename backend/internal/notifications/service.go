package notifications

// Dispatcher gère les notifications opérationnelles (confirmations, alertes stock et WhatsApp).
type Dispatcher struct{}

func NewDispatcher() *Dispatcher {
	return &Dispatcher{}
}
