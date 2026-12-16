package com.shaantroop.ecommerce.controller;

import com.shaantroop.ecommerce.dto.OrderDTO;
import com.shaantroop.ecommerce.dto.UpdateOrderAwbDTO;
import com.shaantroop.ecommerce.dto.UpdateOrderStatusDTO;
import com.shaantroop.ecommerce.exception.ResourceNotFoundException;
import com.shaantroop.ecommerce.model.Order;
import com.shaantroop.ecommerce.repository.OrderRepository;
import com.shaantroop.ecommerce.service.OrderService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/admin/orders")
public class OrderController {

    private final OrderRepository orderRepository;
    private final OrderService orderService;

    public OrderController(OrderRepository orderRepository,
            OrderService orderService) {
        this.orderRepository = orderRepository;
        this.orderService = orderService;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<List<OrderDTO>> getAllOrders() {
        List<Order> orders = orderRepository.findAll(Sort.by(Sort.Direction.DESC, "createdAt"));

        List<OrderDTO> orderDTOs = orders.stream()
                .map(orderService::mapToDTO)
                .collect(Collectors.toList());

        return ResponseEntity.ok(orderDTOs);
    }

    @PutMapping("/{id}/status")
    public ResponseEntity<OrderDTO> updateOrderStatus(
            @PathVariable Long id,
            @Valid @RequestBody UpdateOrderStatusDTO request) {
        return ResponseEntity.ok(orderService.updateOrderStatus(id, request.getStatus()));
    }

    @PutMapping("/{id}/awb")
    @Transactional
    public ResponseEntity<OrderDTO> updateOrderAwb(
            @PathVariable Long id,
            @Valid @RequestBody UpdateOrderAwbDTO request) {

        Order order = orderRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Order", "id", id));

        String awb = request.getAwbNumber() != null ? request.getAwbNumber().trim() : "";
        order.setAwbNumber(awb.isEmpty() ? null : awb);

        // Status stays PROCESSING until NimbusPost webhook reports Picked Up / In Transit
        Order updatedOrder = orderRepository.save(order);
        return ResponseEntity.ok(orderService.mapToDTO(updatedOrder));
    }
}
