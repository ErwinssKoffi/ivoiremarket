package handlers

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

type supplierInput struct {
	CompanyName string `json:"company_name"`
	Country     string `json:"country"`
	Platform    string `json:"platform"`
	WebsiteURL  string `json:"website_url"`
	ContactName string `json:"contact_name"`
	Contact     string `json:"contact"`
	Notes       string `json:"notes"`
}

func decodeSupplierInput(w http.ResponseWriter, r *http.Request) (*supplierInput, bool) {
	var body supplierInput
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données fournisseur invalides")
		return nil, false
	}
	body.CompanyName = strings.TrimSpace(body.CompanyName)
	if body.CompanyName == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Nom de fournisseur requis")
		return nil, false
	}
	if body.Country == "" {
		body.Country = "Chine"
	}
	if body.Platform == "" {
		body.Platform = "Alibaba"
	}
	if !validPlatform(body.Platform) {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Plateforme invalide (Alibaba, AliExpress, 1688, Autre)")
		return nil, false
	}
	return &body, true
}

// UpdateSupplier modifie un fournisseur (parité Express PUT /admin/suppliers/{id}).
func (h *AdminHandler) UpdateSupplier(w http.ResponseWriter, r *http.Request) {
	supID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	body, ok := decodeSupplierInput(w, r)
	if !ok {
		return
	}
	tag, err := h.pool.Exec(r.Context(),
		`UPDATE suppliers SET company_name = $2, country = $3, platform = $4, website_url = $5,
		 contact_name = $6, contact = $7, notes = $8 WHERE id = $1`,
		supID, body.CompanyName, body.Country, body.Platform, body.WebsiteURL, body.ContactName, body.Contact, body.Notes,
	)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur mise à jour fournisseur")
		return
	}
	if tag.RowsAffected() == 0 {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Fournisseur introuvable")
		return
	}
	h.logAudit(r.Context(), actorID(r), "UPDATE_SUPPLIER", "suppliers", supID.String(),
		map[string]string{"company_name": body.CompanyName, "platform": body.Platform}, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Fournisseur mis à jour")
}

// ListPurchases liste les approvisionnements avec leurs lignes (parité Express GET /admin/purchases).
func (h *AdminHandler) ListPurchases(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT po.id, po.supplier_id, s.company_name, s.platform, po.reference, po.status,
		       po.allocation_method, po.purchase_amount, po.transport_cost_xof, po.insurance_cost_xof,
		       po.customs_cost_xof, po.forwarder_cost_xof, po.other_costs_xof, po.total_cost_xof,
		       po.expected_arrival::text, po.received_at::text, po.created_at::text
		FROM purchase_orders po
		JOIN suppliers s ON s.id = po.supplier_id
		ORDER BY po.created_at DESC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture approvisionnements")
		return
	}
	defer rows.Close()

	type itemDTO struct {
		ID                 string  `json:"id"`
		PurchaseOrderID    string  `json:"purchase_order_id"`
		ProductID          string  `json:"product_id"`
		ProductName        string  `json:"product_name"`
		SKU                string  `json:"sku"`
		SupplierReference  string  `json:"supplier_reference"`
		QuantityOrdered    int64   `json:"quantity_ordered"`
		QuantityReceived   int64   `json:"quantity_received"`
		PurchaseUnitPrice  int64   `json:"purchase_unit_price"`
		UnitWeightKg       float64 `json:"unit_weight_kg"`
		LandedUnitCostXOF  int64   `json:"landed_unit_cost_xof"`
	}
	type poDTO struct {
		ID                string    `json:"id"`
		SupplierID        string    `json:"supplier_id"`
		SupplierName      string    `json:"supplier_name"`
		Platform          string    `json:"platform"`
		Reference         string    `json:"reference"`
		Status            string    `json:"status"`
		AllocationMethod  string    `json:"allocation_method"`
		PurchaseAmountXOF int64     `json:"purchase_amount"`
		TransportXOF      int64     `json:"transport_cost_xof"`
		InsuranceXOF      int64     `json:"insurance_cost_xof"`
		CustomsXOF        int64     `json:"customs_cost_xof"`
		ForwarderXOF      int64     `json:"forwarder_cost_xof"`
		OtherXOF          int64     `json:"other_costs_xof"`
		TotalCostXOF      int64     `json:"total_cost_xof"`
		ExpectedArrival   *string   `json:"expected_arrival"`
		ReceivedAt        *string   `json:"received_at"`
		CreatedAt         string    `json:"created_at"`
		Items             []itemDTO `json:"items"`
	}

	out := make([]poDTO, 0)
	for rows.Next() {
		var po poDTO
		if err := rows.Scan(&po.ID, &po.SupplierID, &po.SupplierName, &po.Platform, &po.Reference, &po.Status,
			&po.AllocationMethod, &po.PurchaseAmountXOF, &po.TransportXOF, &po.InsuranceXOF,
			&po.CustomsXOF, &po.ForwarderXOF, &po.OtherXOF, &po.TotalCostXOF,
			&po.ExpectedArrival, &po.ReceivedAt, &po.CreatedAt); err == nil {
			po.Items = make([]itemDTO, 0)
			out = append(out, po)
		}
	}
	rows.Close()

	// Chargement des lignes par approvisionnement (une requête par PO, volumes admin faibles).
	for i := range out {
		itemRows, err := h.pool.Query(r.Context(), `
			SELECT poi.id, poi.purchase_order_id, poi.product_id, p.name, p.sku,
			       poi.supplier_reference, poi.quantity_ordered, poi.quantity_received,
			       poi.purchase_unit_price, poi.unit_weight_kg, poi.landed_unit_cost_xof
			FROM purchase_order_items poi
			JOIN products p ON p.id = poi.product_id
			WHERE poi.purchase_order_id = $1`, out[i].ID)
		if err != nil {
			continue
		}
		for itemRows.Next() {
			var it itemDTO
			if err := itemRows.Scan(&it.ID, &it.PurchaseOrderID, &it.ProductID, &it.ProductName, &it.SKU,
				&it.SupplierReference, &it.QuantityOrdered, &it.QuantityReceived,
				&it.PurchaseUnitPrice, &it.UnitWeightKg, &it.LandedUnitCostXOF); err == nil {
				out[i].Items = append(out[i].Items, it)
			}
		}
		itemRows.Close()
	}
	response.JSON(w, r, http.StatusOK, out, "")
}
