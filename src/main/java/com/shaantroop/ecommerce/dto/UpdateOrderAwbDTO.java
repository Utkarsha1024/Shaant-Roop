package com.shaantroop.ecommerce.dto;

import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class UpdateOrderAwbDTO {

    @Size(max = 100, message = "AWB number cannot exceed 100 characters")
    private String awbNumber;
}